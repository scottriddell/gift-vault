# Decisions

## 2026-12-04 — Plain HTML/CSS/ES modules PWA with IndexedDB and JSON backup
- **Why**: Zero build step, instant loading, works offline on Android and desktop, and IndexedDB stores compressed phone photos cleanly without hitting `localStorage` size limits. JSON export/import keeps data portable with no backend or login required.
- **Commit/owner**: Initial setup (owner: Scott)
