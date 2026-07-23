# Research OS Application Principles

## One Application — Multiple Environments

Research OS is one application. It must not have deployment-specific variants.

The same HTML, CSS, JavaScript, components, templates, and behavior are used on GitHub Pages and on local operating systems.

Forbidden patterns include:

- a GitHub Pages edition
- a desktop edition
- duplicated templates
- hostname-based behavior
- `if (isGitHubPages)` or equivalent platform checks

The application detects capabilities, not platforms.

When a capability is unavailable, the attempted operation returns a clear error. The interface itself does not change into a different edition.

## Local First

Libraries and journal entries are persisted in IndexedDB. Small preferences are persisted in localStorage. Imports and exports are handled in the browser. Research OS does not transmit source or journal data automatically.

## Foundation Relationship

The Foundation defines the rules. The application implements them. Knowledge packages give them purpose.
