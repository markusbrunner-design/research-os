const APP_VERSION = '2.1.1';
const DB_NAME = 'research-os';
const DB_VERSION = 2;
const LOCALE_KEY = 'researchos.locale';
const PROFILE_KEY = 'researchos.profile';
const SUPPORTED_LOCALES = ['de-DE', 'en-US'];
let currentLocale = localStorage.getItem(LOCALE_KEY) || (navigator.language?.toLowerCase().startsWith('en') ? 'en-US' : 'de-DE');
if (!SUPPORTED_LOCALES.includes(currentLocale)) currentLocale = 'de-DE';
let MESSAGES = {};
let masterPrompt = '';
let currentQuestionPrompt = '';
let databasePromise;

const $ = selector => document.querySelector(selector);
const $$ = selector => document.querySelectorAll(selector);
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', {fatal: true});

const AI_PROVIDERS = {
  none: {name:'', url:''},
  chatgpt: {name:'ChatGPT', url:'https://chatgpt.com/'},
  gemini: {name:'Gemini', url:'https://gemini.google.com/app'},
  claude: {name:'Claude', url:'https://claude.ai/new'},
  copilot: {name:'Microsoft Copilot', url:'https://copilot.microsoft.com/'},
  perplexity: {name:'Perplexity', url:'https://www.perplexity.ai/'},
  custom: {name:'', url:''}
};

const capabilities = Object.freeze({
  localStorage: (() => { try { const k='__ros_test__'; localStorage.setItem(k,'1'); localStorage.removeItem(k); return true; } catch { return false; } })(),
  indexedDB: 'indexedDB' in window,
  fileImport: 'FileReader' in window,
  download: 'Blob' in window && 'URL' in window,
  clipboard: Boolean(navigator.clipboard?.writeText),
  zipDeflate: 'DecompressionStream' in window
});

function t(key, vars={}) {
  let value = MESSAGES[key] || key;
  for (const [name,replacement] of Object.entries(vars)) value = value.replaceAll(`{${name}}`, replacement);
  return value;
}

async function loadLocale(locale) {
  if (!SUPPORTED_LOCALES.includes(locale)) locale = 'de-DE';
  const response = await fetch(`./locales/${locale}.json?v=${APP_VERSION}`);
  if (!response.ok) throw new Error(`Locale ${locale} could not be loaded.`);
  const bundle = await response.json();
  currentLocale = locale;
  MESSAGES = bundle.messages || {};
  localStorage.setItem(LOCALE_KEY, locale);
  document.documentElement.lang = locale.split('-')[0];
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const value=t(el.dataset.i18n); if(value===el.dataset.i18n) return;
    if(el.childElementCount===0) el.textContent=value;
    else { const node=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE && n.textContent.trim()); if(node) node.textContent=value+' '; }
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const value=t(el.dataset.i18nPlaceholder); if(value!==el.dataset.i18nPlaceholder) el.placeholder=value;
  });
  $('#languageSelect').value=locale;
  $('#firstLanguage').value=locale;
  applyProfile();
  updatePreferredAiButton();
  await loadMasterPrompt(true);
  await refreshCurrentView();
}

function openDatabase() {
  if (!capabilities.indexedDB) return Promise.reject(new Error('IndexedDB is not supported in this environment.'));
  if (!databasePromise) databasePromise = new Promise((resolve,reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      const db=request.result;
      if(!db.objectStoreNames.contains('sources')) {
        const store=db.createObjectStore('sources',{keyPath:'id',autoIncrement:true});
        store.createIndex('sha256','sha256',{unique:true});
      }
      if(!db.objectStoreNames.contains('journal')) db.createObjectStore('journal',{keyPath:'id',autoIncrement:true});
      if(!db.objectStoreNames.contains('knowledge')) db.createObjectStore('knowledge',{keyPath:'id',autoIncrement:true});
    };
    request.onsuccess=()=>resolve(request.result);
  });
  return databasePromise;
}

async function idbAll(storeName) {
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,'readonly');
    const req=tx.objectStore(storeName).getAll();
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
async function idbGet(storeName,id) {
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const req=db.transaction(storeName,'readonly').objectStore(storeName).get(Number(id));
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
}
async function idbAdd(storeName,value) {
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,'readwrite');
    const req=tx.objectStore(storeName).add(value);
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
}
async function sourceByHash(hash) {
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const req=db.transaction('sources','readonly').objectStore('sources').index('sha256').get(hash);
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
}

async function sha256(bytes) {
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function decodeUtf8(bytes) { try { return dec.decode(bytes); } catch { throw new Error('The selected text file is not valid UTF-8.'); } }
function chunkText(text,target=6000) {
  const normalized=text.replace(/\r\n?/g,'\n').trim();
  if(!normalized) return [];
  const blocks=normalized.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
  const chunks=[]; let current=[]; let size=0; let heading='';
  for(const block of blocks) {
    if(/^#{1,6}\s+/.test(block) || (block.length<140 && !/[.!?]$/.test(block))) heading=block.replace(/^#{1,6}\s+/,'');
    if(current.length && size+block.length>target) { chunks.push({position:chunks.length+1,heading,content:current.join('\n\n')}); current=[]; size=0; }
    current.push(block); size+=block.length+2;
  }
  if(current.length) chunks.push({position:chunks.length+1,heading,content:current.join('\n\n')});
  return chunks;
}
function humanize(value) { return String(value||'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim().replace(/\b\w/g,c=>c.toUpperCase()); }
function readableTitle(filename) { return humanize(filename.replace(/\.[^.]+$/,'').replace(/^[A-Z]?\d+[a-z]?[_-]+/i,'')) || filename; }

function flattenJson(value, path='') {
  const lines=[];
  function walk(v,p) {
    if(v===null||typeof v!=='object') { lines.push(`${p}: ${v}`); return; }
    if(Array.isArray(v)) {
      if(!v.length) { lines.push(`${p}: []`); return; }
      v.forEach((item,i)=>walk(item, p?`${p}[${i}]`:`[${i}]`));
      return;
    }
    const keys=Object.keys(v);
    if(!keys.length) { lines.push(`${p}: {}`); return; }
    for(const k of keys) walk(v[k], p?`${p}.${k}`:k);
  }
  walk(value,path);
  return lines;
}
function jsonToSearchableText(value) { return flattenJson(value).join('\n\n'); }

function readProfile(){ try{return JSON.parse(localStorage.getItem(PROFILE_KEY)||'{}')}catch{return{}} }
function saveProfile(profile){ localStorage.setItem(PROFILE_KEY,JSON.stringify(profile)); applyProfile(); }
function applyProfile(){
  const p=readProfile();
  if($('#journalAuthor')) $('#journalAuthor').value=p.name||'';
  if($('#profileName')) $('#profileName').value=p.name||'';
  if($('#profileRole')) $('#profileRole').value=p.role||'';
  if($('#profileMotto')) $('#profileMotto').value=p.motto||'';
  const provider=p.aiProvider||'none';
  if($('#profileAiProvider')) $('#profileAiProvider').value=provider;
  if($('#profileAiUrl')) $('#profileAiUrl').value=p.aiUrl??(AI_PROVIDERS[provider]?.url||'');
  updateAiUrlField(); updatePreferredAiButton();
  if($('#welcomeTitle')) $('#welcomeTitle').textContent=p.name?t('home.titleNamed',{name:p.name}):t('home.title');
}
function selectedAi(profile=readProfile()) { const provider=profile.aiProvider||'none'; const c=AI_PROVIDERS[provider]||AI_PROVIDERS.none; return {provider,name:provider==='custom'?(profile.aiName||t('ai.custom')):(provider==='none'?t('ai.none'):c.name),url:profile.aiUrl??c.url}; }
function isSafeHttpUrl(value){ if(!value)return false; try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)}catch{return false} }
function updateAiUrlField(){ const s=$('#profileAiProvider'),r=$('#customAiUrlRow'),f=$('#profileAiUrl'); if(!s||!r||!f)return; const p=s.value||'none'; r.hidden=p==='none'; const saved=readProfile(); f.value=(saved.aiProvider===p?saved.aiUrl:null)??(AI_PROVIDERS[p]?.url||''); f.placeholder=p==='custom'?t('card.ai.customUrlPh'):t('card.ai.urlPh'); }
function updatePreferredAiButton(){ const b=$('#openPreferredAi'); if(!b)return; const ai=selectedAi(); b.textContent=ai.url?t('ai.openDynamic',{name:ai.name}):t('ai.configure'); }

function showView(id){ $$('.view').forEach(v=>v.classList.toggle('active',v.id===id)); $$('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===id)); refreshCurrentView(); }
async function refreshCurrentView(){ const active=$('.view.active')?.id; if(active==='home') await loadStats(); if(active==='library') await loadSources(); if(active==='journal') {applyProfile();await loadJournal()} if(active==='card')applyProfile(); if(active==='ai')await loadMasterPrompt(); }
window.showView=showView;

async function loadStats(){ const [sources,journal]=await Promise.all([idbAll('sources'),idbAll('journal')]); const passages=sources.reduce((n,s)=>n+(s.passages?.length||0),0); $('#stats').innerHTML=[[t('stats.sources'),sources.length],[t('stats.passages'),passages],[t('stats.thoughts'),journal.length]].map(x=>`<div class="stat"><b>${x[1]}</b><span>${x[0]}</span></div>`).join(''); }
async function loadSources(){ const sources=(await idbAll('sources')).sort((a,b)=>a.title.localeCompare(b.title)); $('#sources').innerHTML=sources.length?sources.map(s=>`<article class="card"><h3>${esc(s.title)}</h3><div class="meta">${esc(s.author||t('common.unknownCreator'))} · ${s.passages.length} ${t('common.passages')}${s.packageName?` · ${t('common.package')}: ${esc(s.packageName)}`:''} · <span class="visibility-badge">${t(s.visibility==='public'?'library.visibility.public':'library.visibility.private')}</span>${s.format==='json'?` · <span class="visibility-badge">${t('common.formatJson')}</span>`:''}</div><button type="button" data-source-id="${s.id}">Quelle lesen</button></article>`).join(''):`<p class="meta">${t('common.noSources')}</p>`; $('#sources').querySelectorAll('[data-source-id]').forEach(b=>b.addEventListener('click',()=>openSource(b.dataset.sourceId))); }

async function importSourceRecord({filename,bytes,title='',author='',sourceId='',packageId='',sourcePath='',packageName='',visibility='private'}) {
  if(!/\.(txt|md|json)$/i.test(filename)) throw new Error('Only UTF-8 TXT, Markdown, and JSON files are supported.');
  const hash=await sha256(bytes); const existing=await sourceByHash(hash); if(existing)return {duplicate:true,title:existing.title,passages:0};
  const isJson=/\.json$/i.test(filename);
  const rawText=decodeUtf8(bytes);
  let content, format='text', jsonData=null;
  if(isJson) {
    try { jsonData=JSON.parse(rawText); } catch { throw new Error('The selected JSON file is not valid JSON.'); }
    content=JSON.stringify(jsonData,null,2);
    format='json';
  } else {
    content=rawText;
  }
  const searchableText=isJson?jsonToSearchableText(jsonData):content;
  const passages=chunkText(searchableText); if(!passages.length)throw new Error('The source contains no readable text.');
  const id=await idbAdd('sources',{title:title.trim()||readableTitle(filename),author:author.trim(),sourceId:String(sourceId||'').trim(),packageId:String(packageId||'').trim(),sourcePath:String(sourcePath||filename).trim(),filename,sha256:hash,packageName:packageName.trim(),visibility:visibility==='public'?'public':'private',format,content,passages,createdAt:new Date().toISOString()});
  return {id,duplicate:false,title:title.trim()||readableTitle(filename),passages:passages.length};
}

function u16(d,o){return d[o]|d[o+1]<<8} function u32(d,o){return (d[o]|d[o+1]<<8|d[o+2]<<16|d[o+3]<<24)>>>0}
async function inflateRaw(bytes){ if(!capabilities.zipDeflate)throw new Error('Compressed ZIP files are not supported by this browser.'); const ds=new DecompressionStream('deflate-raw'); return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer()); }
async function readZip(buffer){
  const d=new Uint8Array(buffer); let eocd=-1; for(let i=d.length-22;i>=Math.max(0,d.length-65557);i--){if(u32(d,i)===0x06054b50){eocd=i;break}} if(eocd<0)throw new Error('The selected file is not a valid ZIP archive.');
  const count=u16(d,eocd+10), cdOffset=u32(d,eocd+16); let p=cdOffset; const files=new Map();
  for(let n=0;n<count;n++){ if(u32(d,p)!==0x02014b50)throw new Error('The ZIP directory is invalid.'); const method=u16(d,p+10), compSize=u32(d,p+20), nameLen=u16(d,p+28), extraLen=u16(d,p+30), commentLen=u16(d,p+32), localOffset=u32(d,p+42); const name=new TextDecoder().decode(d.slice(p+46,p+46+nameLen)); p+=46+nameLen+extraLen+commentLen; if(name.endsWith('/')||name.includes('../')||name.startsWith('/'))continue; if(u32(d,localOffset)!==0x04034b50)continue; const ln=u16(d,localOffset+26), le=u16(d,localOffset+28), start=localOffset+30+ln+le; const packed=d.slice(start,start+compSize); let data; if(method===0)data=packed; else if(method===8)data=await inflateRaw(packed); else continue; files.set(name.replaceAll('\\','/'),data); }
  return files;
}
async function importPackageFile(file){
  if(!/\.(zip|rpk)$/i.test(file.name))throw new Error('A knowledge package must be a ZIP or RPK file.'); if(file.size>250*1024*1024)throw new Error('The package is larger than 250 MB.');
  const files=await readZip(await file.arrayBuffer()); const find=(name)=>[...files.entries()].find(([k])=>k.toLowerCase()===name.toLowerCase())?.[1];
  let manifest={}; const mb=find('manifest.json')||[...files.entries()].find(([k])=>k.toLowerCase().endsWith('/manifest.json'))?.[1]; if(mb){try{manifest=JSON.parse(decodeUtf8(mb))}catch{throw new Error('manifest.json is not valid JSON or UTF-8.')}}
  let sourceList=[]; const sb=find('sources.json')||[...files.entries()].find(([k])=>k.toLowerCase().endsWith('/sources.json'))?.[1]; if(sb){try{sourceList=JSON.parse(decodeUtf8(sb));if(!Array.isArray(sourceList))sourceList=[]}catch{throw new Error('sources.json is not valid JSON or UTF-8.')}} else if(Array.isArray(manifest.sources)) sourceList=manifest.sources;
  const meta=new Map(); for(const s of sourceList){if(s&&typeof s==='object'&&s.path){meta.set(String(s.path).replace(/^\.\//,''),s);meta.set(String(s.path).split('/').pop(),s)}}
  const visibility=manifest.visibility==='public'?'public':'private'; const packageName=manifest.name||file.name.replace(/\.(zip|rpk)$/i,''); const packageId=String(manifest.id||'').trim(); let imported=0,duplicates=0,skipped=0,passages=0,errors=[];
  const PACKAGE_METADATA_JSON=/(^|\/)(manifest|sources|relations|citations|source_hashes|editorial_history|integration_log|planned_sources)\.json$/i;
  for(const [path,bytes] of files){
    const lower=path.toLowerCase();
    const isTxtMd=/\.(txt|md)$/i.test(path)&&!/(^|\/)(readme|license)[^/]*$/i.test(path);
    const isDataJson=/\.json$/i.test(path)&&(lower.startsWith('data/')||lower.includes('/data/'))&&!PACKAGE_METADATA_JSON.test(path);
    if(!isTxtMd&&!isDataJson)continue;
    const m=meta.get(path)||meta.get(path.split('/').pop())||{}; try{const r=await importSourceRecord({filename:path.split('/').pop(),bytes,title:m.title||'',author:m.author||manifest.author||manifest.creator||'',sourceId:m.id||'',packageId,sourcePath:path,packageName,visibility}); if(r.duplicate)duplicates++; else{imported++;passages+=r.passages}}catch(e){skipped++;if(errors.length<5)errors.push(`${path}: ${e.message}`)}}
  if(!imported&&!duplicates&&!skipped)throw new Error('No UTF-8 TXT, Markdown, or JSON sources were found in this package.'); return {package:packageName,visibility,imported,duplicates,skipped,passages,errors};
}

function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
function put16(a,v){a.push(v&255,v>>>8&255)} function put32(a,v){a.push(v&255,v>>>8&255,v>>>16&255,v>>>24&255)}
function createZip(fileMap){ const local=[],central=[]; let offset=0,count=0; for(const [name,value] of Object.entries(fileMap)){const nb=enc.encode(name),data=typeof value==='string'?enc.encode(value):value,crc=crc32(data),head=[];put32(head,0x04034b50);put16(head,20);put16(head,0);put16(head,0);put16(head,0);put16(head,0);put32(head,crc);put32(head,data.length);put32(head,data.length);put16(head,nb.length);put16(head,0);local.push(new Uint8Array(head),nb,data);const ch=[];put32(ch,0x02014b50);put16(ch,20);put16(ch,20);put16(ch,0);put16(ch,0);put16(ch,0);put16(ch,0);put32(ch,crc);put32(ch,data.length);put32(ch,data.length);put16(ch,nb.length);put16(ch,0);put16(ch,0);put16(ch,0);put16(ch,0);put32(ch,0);put32(ch,offset);central.push(new Uint8Array(ch),nb);offset+=head.length+nb.length+data.length;count++} const centralSize=central.reduce((n,x)=>n+x.length,0),end=[];put32(end,0x06054b50);put16(end,0);put16(end,0);put16(end,count);put16(end,count);put32(end,centralSize);put32(end,offset);put16(end,0);return new Blob([...local,...central,new Uint8Array(end)],{type:'application/zip'}); }
function downloadBlob(blob,filename){if(!capabilities.download)throw new Error('Downloads are not supported in this environment.');const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

function showPackageFeedback(kind,title,text,details=[]){const s=$('#packageStatus');s.hidden=false;s.className=`feedback ${kind}`;s.innerHTML=`<strong>${esc(title)}</strong><span>${esc(text)}</span>${details.length?`<ul>${details.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}`}
function formatBytes(bytes){if(bytes<1024)return`${bytes} B`;if(bytes<1048576)return`${(bytes/1024).toFixed(1)} KB`;return`${(bytes/1048576).toFixed(1)} MB`}
function formatDate(value){if(!value)return'';const d=new Date(value);return Number.isNaN(d.getTime())?value:new Intl.DateTimeFormat(currentLocale,{dateStyle:'medium',timeStyle:'short'}).format(d)}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function highlightText(text,q){const safe=esc(text);if(!q)return safe;const e=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return safe.replace(new RegExp(`(${e})`,'gi'),'<mark>$1</mark>')}

async function openSource(id,passagePosition){const s=await idbGet('sources',id);if(!s)return;const header=`<p class="eyebrow">${t('common.originalSource')}</p><h1>${esc(s.title)}</h1><p class="meta">${esc(s.author||t('common.unknownCreator'))}</p>`;if(s.format==='json'){$('#readerContent').innerHTML=header+`<pre class="json-view">${esc(s.content)}</pre>`}else{$('#readerContent').innerHTML=header+s.passages.map(p=>`<section id="p${p.position}" class="passage"><div class="meta">${t('common.section')} ${p.position}${p.heading?' · '+esc(p.heading):''}</div>${esc(p.content).replaceAll('\n','<br>')}</section>`).join('')}reader.showModal();if(passagePosition)setTimeout(()=>$('#p'+passagePosition)?.scrollIntoView({behavior:'smooth'}),100)}

async function loadJournal(){const entries=(await idbAll('journal')).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));$('#entries').innerHTML=entries.length?entries.map(e=>`<article class="card"><div class="tag">${esc(e.thoughtType||t('thought.idea'))}</div><h3>${esc(e.title)}</h3><div class="meta">${esc(e.author||t('common.unknownName'))} · ${formatDate(e.createdAt)}</div><p>${esc(e.content).replaceAll('\n','<br>')}</p></article>`).join(''):`<p class="meta">${t('common.noJournal')}</p>`}

async function loadMasterPrompt(force=false){if(masterPrompt&&!force)return;try{const r=await fetch(`./assets/research-protocol.${currentLocale}.txt?v=${APP_VERSION}`);if(!r.ok)throw new Error('Research Protocol could not be loaded.');masterPrompt=await r.text();$('#masterPromptPreview').value=masterPrompt}catch(e){$('#masterPromptStatus').textContent=e.message}}
function makeQuestionPrompt(q){return `${masterPrompt.trim()}\n\n---\n\nRESEARCH QUESTION\n${q.trim()}\n\nUse only the supplied Research OS workspace files as the knowledge base. If the question asks for a named author's view, activate AUTHOR-FIDELITY MODE: reconstruct that author's position only from that author's supplied primary sources; do not replace, harmonize, or blend it with standard, majority, orthodox, external, or other authors' views unless the user explicitly requests comparison or external context. Separate directly supported findings from interpretation and cite source, work, Research OS source ID, section, and page markers whenever available.`}
async function copyText(text,preview,status,success){if(!text)return;try{await navigator.clipboard.writeText(text);status.textContent=success}catch{preview.focus();preview.select();status.textContent=t('clipboard.failed')}}
async function exportAiWorkspace(){
const [sources,journal,knowledge]=await Promise.all([
  idbAll('sources'),
  idbAll('journal'),
  idbAll('knowledge').catch(()=>[])
]);
const files={};
const groups=new Map();

for(const s of sources){
 const key=s.author||t('common.unknownCreator');
 if(!groups.has(key))groups.set(key,{text:[],json:[]});
 groups.get(key)[s.format==='json'?'json':'text'].push(s);
}
for(const [author,g] of groups){
 const safe=author.replace(/[^A-Za-z0-9._-]+/g,'_')||'unknown';
 if(g.text.length) files[`library/${safe}.txt`]=g.text.map(s=>`# ${s.title}\nAuthor: ${s.author||''}\nResearch OS Source ID: ${s.sourceId||''}\nPackage ID: ${s.packageId||''}\nOriginal package path: ${s.sourcePath||''}\n\n${s.content}`).join('\n\n============================================================\n\n');
 g.json.forEach((s,i)=>{
  const name=(s.title||`source-${i+1}`).replace(/[^A-Za-z0-9._-]+/g,'_')||`source-${i+1}`;
  files[`library/${safe}/${name}.json`]=s.content;
 });
}
files['journal/research-journal.txt']=journal.map(e=>`# ${e.title}\nType: ${e.thoughtType}\n\n${e.content}`).join('\n\n---\n\n');
if(knowledge.length){
 files['knowledge/knowledge.json']=JSON.stringify(knowledge,null,2);
}
files['RESEARCH_PROTOCOL.txt']=masterPrompt;
files['README.txt']='Research OS AI Workspace v2.1.0 with JSON source and knowledge export.';
downloadBlob(createZip(files),'research-os-ai-workspace.zip')
}
async function exportJournal(){const journal=await idbAll('journal');const manifest={format:'research-os-package',format_version:'1.0',id:'personal.research-journal',name:'Personal Research Journal',version:'1.0.0',visibility:'private',default_language:currentLocale.split('-')[0],description:'A private Research OS journal package.'};const sources=[];const files={'manifest.json':JSON.stringify(manifest,null,2)};journal.forEach((e,i)=>{const path=`data/journal-${String(i+1).padStart(4,'0')}.txt`;files[path]=`Title: ${e.title}\nType: ${e.thoughtType}\nAuthor: ${e.author||''}\nCreated: ${e.createdAt}\n\n${e.content}`;sources.push({id:`journal-${i+1}`,title:e.title,path,language:currentLocale.split('-')[0],author:e.author||'',notes:`thought_type=${e.thoughtType}; created_at=${e.createdAt}`})});files['sources.json']=JSON.stringify(sources,null,2);files['relations.json']='[]';files['citations.json']=JSON.stringify({schema_version:'1.0',anchors:[]},null,2);downloadBlob(createZip(files),'research-os-journal.rpk')}
async function importJournalPackage(file){const files=await readZip(await file.arrayBuffer());let imported=0;for(const [path,bytes] of files){if(!/data\/journal-.*\.txt$/i.test(path))continue;const text=decodeUtf8(bytes);const [header,...body]=text.split(/\n\n/);const fields={};for(const line of header.split('\n')){const i=line.indexOf(':');if(i>0)fields[line.slice(0,i).trim().toLowerCase()]=line.slice(i+1).trim()}await idbAdd('journal',{title:fields.title||readableTitle(path),thoughtType:fields.type||'Idea',author:fields.author||'',createdAt:fields.created||new Date().toISOString(),content:body.join('\n\n')});imported++}return imported}

function bindEvents(){
  $$('nav button').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
  $('#packageFile').addEventListener('change',()=>{const f=$('#packageFile').files?.[0];$('#packageDrop').classList.toggle('selected',Boolean(f));$('#packageFileLabel').textContent=f?`${f.name} · ${formatBytes(f.size)}`:t('library.package.select')});
  $('#packageUpload').addEventListener('submit',async e=>{e.preventDefault();const f=$('#packageFile').files?.[0];if(!f){showPackageFeedback('error',t('library.package.noneTitle'),t('library.package.noneText'));return}$('#packageButton').disabled=true;showPackageFeedback('working',t('library.package.importing'),t('library.package.phase.check'));try{const d=await importPackageFile(f);const details=[];if(d.duplicates)details.push(t('library.package.duplicates',{count:d.duplicates}));if(d.skipped)details.push(t('library.package.skipped',{count:d.skipped}));details.push(...d.errors);showPackageFeedback('success',d.imported?t('library.package.successTitle'):t('library.package.existsTitle'),d.imported?t('library.package.successText',{imported:d.imported,passages:d.passages}):t('library.package.existsText'),details);e.target.reset();$('#packageDrop').classList.remove('selected');$('#packageFileLabel').textContent=t('library.package.select');await Promise.all([loadSources(),loadStats()])}catch(err){showPackageFeedback('error',t('library.package.failedTitle'),err.message,[t('common.selectedFile',{name:f.name})])}finally{$('#packageButton').disabled=false}});
  $('#upload').addEventListener('submit',async e=>{e.preventDefault();const f=e.target.elements.file.files?.[0],status=$('#uploadStatus');status.textContent=t('library.source.importing');try{const r=await importSourceRecord({filename:f.name,bytes:new Uint8Array(await f.arrayBuffer()),title:e.target.elements.title.value,author:e.target.elements.author.value});status.textContent=r.duplicate?t('library.source.duplicate'):t('library.source.imported',{title:r.title,passages:r.passages});e.target.reset();await Promise.all([loadSources(),loadStats()])}catch(err){status.textContent=err.message}});
  $('#textSearchForm').addEventListener('submit',async e=>{e.preventDefault();const q=$('#searchTerm').value.trim().toLowerCase();$('#searchSummary').textContent=t('search.running');const [sources,journal]=await Promise.all([idbAll('sources'),idbAll('journal')]);const results=[];for(const s of sources)for(const p of s.passages){const i=p.content.toLowerCase().indexOf(q);if(i>=0)results.push({kind:'source',sourceId:s.id,position:p.position,title:s.title,author:s.author,snippet:p.content.slice(Math.max(0,i-100),i+q.length+150)})}for(const j of journal){const i=j.content.toLowerCase().indexOf(q);if(i>=0)results.push({kind:'journal',title:j.title,author:j.author,thoughtType:j.thoughtType,createdAt:j.createdAt,snippet:j.content.slice(Math.max(0,i-100),i+q.length+150)})}const sc=results.filter(x=>x.kind==='source').length,jc=results.length-sc;$('#searchSummary').textContent=results.length?t('search.found',{total:results.length,sources:sc,journal:jc}):t('search.none',{query:q});$('#searchResults').innerHTML=results.slice(0,200).map((x,i)=>x.kind==='source'?`<article class="card search-hit"><div class="tag">${t('common.source')}</div><h3>${esc(x.title)}</h3><div class="meta">${esc(x.author||t('common.unknownCreator'))} · ${t('common.section')} ${x.position}</div><p>${highlightText(x.snippet,q)}</p><button type="button" data-result="${i}">${t('common.readOriginal')}</button></article>`:`<article class="card search-hit journal-hit"><div class="tag">${t('search.journalTag',{type:esc(x.thoughtType||t('common.thought'))})}</div><h3>${esc(x.title)}</h3><div class="meta">${esc(x.author||t('common.unknownName'))} · ${formatDate(x.createdAt)}</div><p>${highlightText(x.snippet,q)}</p></article>`).join('');$('#searchResults').querySelectorAll('[data-result]').forEach(b=>{const x=results[Number(b.dataset.result)];b.addEventListener('click',()=>openSource(x.sourceId,x.position))})});
  $('#copyMasterPrompt').addEventListener('click',async()=>{await loadMasterPrompt();copyText(masterPrompt,$('#masterPromptPreview'),$('#masterPromptStatus'),t('ai.protocolCopied'))});
  $('#openPreferredAi').addEventListener('click',()=>{const ai=selectedAi();if(!ai.url){showView('card');$('#profileStatus').textContent=t('ai.chooseProvider');return}if(!isSafeHttpUrl(ai.url)){ $('#masterPromptStatus').textContent=t('ai.invalidUrl');return}window.open(ai.url,'_blank','noopener,noreferrer');$('#masterPromptStatus').textContent=t('ai.opened',{name:ai.name})});
  $('#aiQuestionForm').addEventListener('submit',async e=>{e.preventDefault();await loadMasterPrompt();currentQuestionPrompt=makeQuestionPrompt($('#aiQuestion').value);$('#questionPromptPreview').value=currentQuestionPrompt;$('#questionPromptArea').hidden=false;$('#questionPromptStatus').textContent=t('ai.ready')});
  $('#copyQuestionPrompt').addEventListener('click',()=>copyText(currentQuestionPrompt,$('#questionPromptPreview'),$('#questionPromptStatus'),t('ai.assignmentCopied')));
  $('#downloadAiWorkspace').addEventListener('click',async e=>{e.preventDefault();try{await exportAiWorkspace()}catch(err){$('#masterPromptStatus').textContent=err.message}});
  $('#journalForm').addEventListener('submit',async e=>{e.preventDefault();const author=$('#journalAuthor').value.trim(),p=readProfile();if(author&&author!==p.name)saveProfile({...p,name:author});await idbAdd('journal',{title:$('#journalTitle').value.trim(),content:$('#journalContent').value.trim(),author,thoughtType:$('#thoughtType').value,createdAt:new Date().toISOString()});$('#journalTitle').value='';$('#journalContent').value='';await Promise.all([loadJournal(),loadStats()])});
  $('#exportJournalPackage').addEventListener('click',async e=>{e.preventDefault();try{await exportJournal()}catch(err){$('#journalPackageStatus').textContent=err.message}});
  $('#journalPackageFile').addEventListener('change',async()=>{const f=$('#journalPackageFile').files?.[0];if(!f)return;const s=$('#journalPackageStatus');s.textContent=t('journal.package.checking',{name:f.name});try{const n=await importJournalPackage(f);s.textContent=t('journal.package.imported',{imported:n});await Promise.all([loadJournal(),loadStats()])}catch(err){s.textContent=err.message}$('#journalPackageFile').value=''});
  $('#profileForm').addEventListener('submit',e=>{e.preventDefault();const aiProvider=$('#profileAiProvider').value,aiUrl=aiProvider==='none'?'':$('#profileAiUrl').value.trim();if(aiProvider!=='none'&&!isSafeHttpUrl(aiUrl)){ $('#profileStatus').textContent=t('profile.invalidUrl');return}saveProfile({name:$('#profileName').value.trim(),role:$('#profileRole').value.trim(),motto:$('#profileMotto').value.trim(),aiProvider,aiUrl});$('#profileStatus').textContent=t('profile.saved')});
  $('#profileAiProvider').addEventListener('change',updateAiUrlField);
  $('#saveFirstName').addEventListener('click',()=>{const name=$('#firstName').value.trim(),aiProvider=$('#firstAiProvider').value,aiUrl=aiProvider==='none'?'':$('#firstAiUrl').value.trim();if(aiProvider!=='none'&&!isSafeHttpUrl(aiUrl)){ $('#firstAiUrl').focus();return}saveProfile({name,role:'',motto:'',aiProvider,aiUrl});firstWelcome.close()});
  $('#skipFirstName').addEventListener('click',()=>firstWelcome.close());
  $('#firstAiProvider').addEventListener('change',()=>{const p=$('#firstAiProvider').value,f=$('#firstAiUrl');f.hidden=p==='none';f.value=AI_PROVIDERS[p]?.url||'';f.placeholder=p==='custom'?t('card.ai.customUrlPh'):t('card.ai.urlPh')});
  $('#languageSelect').addEventListener('change',()=>loadLocale($('#languageSelect').value)); $('#firstLanguage').addEventListener('change',()=>loadLocale($('#firstLanguage').value));
}

async function initialize(){
  if(!capabilities.indexedDB) throw new Error('IndexedDB is required.');
  if($('#appVersion')) $('#appVersion').textContent=APP_VERSION;
  await openDatabase(); bindEvents(); await loadLocale(currentLocale); applyProfile(); await loadStats();
  const p=$('#firstAiProvider').value,f=$('#firstAiUrl');f.hidden=p==='none';
  if(!readProfile().name) firstWelcome.showModal();
}
initialize().catch(error=>{console.error(error);document.body.insertAdjacentHTML('afterbegin',`<div class="feedback error" style="margin:1rem"><strong>Research OS could not start.</strong><span>${esc(error.message)}</span></div>`)});
