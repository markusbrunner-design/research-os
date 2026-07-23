from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
STATIC=ROOT/'app'/'static'

def test_static_entrypoint_exists():
    assert (STATIC/'index.html').is_file()
    assert (STATIC/'app.js').is_file()
    assert (STATIC/'styles.css').is_file()

def test_relative_static_paths_for_pages():
    html=(STATIC/'index.html').read_text(encoding='utf-8')
    assert 'href="./styles.css"' in html
    assert 'src="./app.js"' in html
    assert '/api/' not in html

def test_one_application_no_platform_branches():
    js=(STATIC/'app.js').read_text(encoding='utf-8')
    forbidden=['isGithubPages','isGitHubPages','location.hostname','github.io']
    for value in forbidden:
        assert value not in js

def test_foundation_package_fields_supported():
    js=(STATIC/'app.js').read_text(encoding='utf-8')
    for value in ['manifest.json','sources.json','relations.json','citations.json','format_version','visibility']:
        assert value in js
