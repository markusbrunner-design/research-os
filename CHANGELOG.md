# Changelog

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
