# Research OS Community Edition

Research OS is a local-first research workspace for source libraries, exact text search, AI-assisted investigation, and a personal research journal.

Version 2.0.0 implements Research OS Foundation 2.0.0 and uses one identical application in every environment.

## One Application

The same files run on:

- GitHub Pages
- the included local Python server
- any ordinary static web server

There is no separate demo build, desktop UI, or deployment-specific template. The application detects browser capabilities and reports an error only when a required capability is unavailable.

## Local-First Storage

- Libraries and journal entries are stored in IndexedDB in the current browser profile.
- Profile and language settings are stored in localStorage.
- Imported files are not uploaded by Research OS.
- AI workspaces and journal packages are created as browser downloads.

Browser data belongs to the specific browser profile and origin. The GitHub Pages installation and a local installation therefore use separate local databases even though they run the same application. Export data before clearing browser storage or changing browsers.

## Start Locally

### Windows

Run `start.bat`.

### macOS or Linux

```bash
chmod +x start.sh
./start.sh
```

Then open `http://127.0.0.1:8000`.

## GitHub Pages

The included workflow publishes `app/static` without modifying it. Enable GitHub Pages with **GitHub Actions** as the source.

## Knowledge Packages

Research OS 2.0 supports Research OS Package Standard 1.0:

```text
package/
├── manifest.json
├── sources.json
├── relations.json
├── citations.json
└── data/
```

Public and private packages use the same format. Private packages remain local unless the user exports or shares them.

## Foundation

The general package standard and permanent project constitution live only in `research-os-foundation`. This application implements that standard; it does not duplicate the Foundation repository.

> Research OS grows through knowledge, not through architecture.


## Platform Freeze

Research OS Community Edition 2.0.4 is the final frozen application release. Future work belongs in Research OS Packages. Corrections may address defects, security, compatibility, performance, or documentation without changing the architecture.
