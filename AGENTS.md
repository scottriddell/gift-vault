# GiftVault — Agent Rulebook

## Commands

| Task | Command |
| --- | --- |
| Run unit tests | `node --test tests/core.test.js` |
| Serve locally | `npx --yes serve . -l 8780` |

## File layout

- `index.html` — Mobile-first app shell and modals
- `styles.css` — Styling (responsive for Android mobile and desktop)
- `manifest.webmanifest`, `sw.js`, `icons/icon.svg` — PWA manifest, offline cache, icon
- `src/dates.js` — Pure date, countdown, turning age, and calendar grid helpers
- `src/model.js` — Pure URL normalization, spend summaries, and backup validation
- `src/db.js` — IndexedDB persistence (`giftvault-db`)
- `src/photos.js` — Client-side photo compression via canvas
- `src/app.js` — UI state, rendering, and event handling
- `tests/core.test.js` — Unit tests (`node --test`)

## Ground rules

- Keep it plain HTML/CSS/ES modules with zero runtime npm dependencies.
- Target Android mobile browsers (Chrome/Firefox) and desktop Firefox/Chrome.
- Use NZ local dates and NZD (`$`) defaults; never store unescaped HTML from user input.
- Never commit build output, secrets, or scratch screenshots.
- Keep `PROJECT.md`, `AGENTS.md`, `README.md`, `DECISIONS.md`, and `CHANGES.md` updated in the same commit as relevant changes.

## Where things stand

- v1 implemented with Upcoming countdowns, Calendar view, People & Person Detail (Birthday + Christmas), Gift ideas with clickable links & compressed photos, purchase price tracking, Unallocated Stash with one-tap assign, and JSON backup/restore.
