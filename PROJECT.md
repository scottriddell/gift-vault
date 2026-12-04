# GiftVault

A mobile-first, offline-capable web app (PWA) for tracking birthdays, Christmas, gift ideas (with clickable links and photos), purchase prices, and a miscellaneous/unallocated gift stash.

## How to run

Serve the folder with any static HTTP server (needed for ES modules and PWA service worker), e.g.:

```powershell
npx --yes serve C:\Dev\gift-vault -l 8780
```

Then open `http://localhost:8780` in Firefox or Chrome.

## How to test

```powershell
node --test tests/core.test.js
```

## Key decisions

- Plain HTML/CSS/ES modules + IndexedDB + JSON backup/restore — see [DECISIONS.md](DECISIONS.md).

## What's next

- Publish to GitHub Pages (or another HTTPS host) so it can be installed on Android home screen as a PWA.
- Add optional gift budget targets or year-over-year gift history filters if needed.
