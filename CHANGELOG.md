# Changelog

# Research OS Community Edition 2.1.1

## Fixed

- The visible app version in the sidebar is now populated from the single `APP_VERSION` constant in `app.js` instead of a hardcoded string in `index.html`, so it no longer needs manual adjustment on every release.
- Removed a duplicate, hardcoded `<script>` tag that loaded `app.js` twice with a stale cache-busting version.

# Research OS Community Edition 2.1.0

## Changes

- Added full JSON source import (single-file upload and inside RPK/ZIP packages under `data/`).
- JSON sources are parsed, stored in IndexedDB alongside TXT/MD sources, and flattened into searchable passages so the full-text search covers JSON content too.
- The library reader shows JSON sources as formatted JSON.
- Export (AI workspace) writes JSON sources back out as `.json` files, while TXT/MD sources keep their existing combined `.txt` export.
- Package metadata files (manifest.json, sources.json, relations.json, citations.json, source_hashes.json, etc.) are still excluded from import as content sources.

# Research OS Community Edition 2.0.4

## Changes

- Kept the v2.0.2 directory structure unchanged.
- Added JSON export support as an extension of the existing export workflow.
- Existing TXT/MD exports remain unchanged.
- Existing packages remain compatible.
- Application version is centralized as 2.0.4.

## 2.0.4 — 2026-07-28

### Fixed

- Added an explicit AUTHOR-FIDELITY MODE to both Research Protocol language versions.
- Prevented named-author answers from being silently blended with majority, orthodox, external, or other authors' views.
- Added a specific rule for Scripture-only responses: the requested author's documented interpretation remains controlling even when only Bible references are shown.
- Preserved Research OS source IDs, package IDs, and original package paths during package import and AI workspace export.
- Reinforced author fidelity in the generated question prompt.

### Compatibility

- No change to Research OS Foundation 2.0.0.
- No change to Package Format 1.0.
- No database migration or new application architecture.
- Existing imported records remain usable; durable source identifiers are populated on future package imports.

## 2.0.0 — 2026-07-23

### Changed

- Rebuilt the application on Research OS Foundation 2.0.0.
- Replaced server-side library and journal persistence with browser-local IndexedDB.
- Unified local operation and GitHub Pages into one identical static application.
- Replaced API-dependent package import, text search, journal, and export workflows with browser-native implementations.
- Updated package import to Research OS Package Standard 1.0.
- Reduced repository documentation and removed the duplicated Foundation/Charter architecture.

### Added

- GitHub Pages deployment workflow.
- Browser-local ZIP/RPK import and export.
- Client-side AI workspace generation.
- Capability-based startup and operation errors.

### Final Freeze

- Aligned application metadata and documentation with Research OS Foundation 2.0.0.
- Added canonical `relations.json` and `citations.json` to journal package export.
- Declared Research OS 2.0.0 final and frozen.

### Privacy

- Libraries and journal entries remain in the current browser profile.
- Research OS sends no source or journal data automatically.

## 2.0.4
- Added optional recursive data JSON import support.
- Existing TXT/MD package handling unchanged.
