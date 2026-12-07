# Stardew

Single-file offline launcher for the Stardew Valley WASM port, run with ConcernedApe's written permission (non-commercial, credit kept).

## Layout

- `Platform/Zero/` launcher source: Config, Motion, Errors, Backend, Archive, Saves, Runtime, Frontend, Launcher.html, plus the Publish, Bundle and Prepare tools. `Console.js` and `Console.css` are the developer console (press / on the loading screen). Prepare bakes them into the release's `Framework/dotnet.js`, so they update with releases.
- `Platform/SDK/` node tests for Backend, Archive and Bundle.
- `Platform/Releases/<YY>/<M>/<N>/` one folder per release, changed files only, with a `Signed.json`.
- `Platform/Dist/` built launcher, gitignored.
- `Latest.json` signed manifest the launcher fetches.
- `Docs/` documentation.

## Releases

Version 26.12.1 lives in `Platform/Releases/26/12/1/`. A release holds only changed files; `Publish.js` inherits the rest from the previous `Signed.json`. Payload names there (Content.tar00, Framework/*) are fixed by the runtime and exempt from the PascalCase rule.

## Shipping

1. Add the release folder.
2. `node Platform/Zero/Publish.js` signs it (key from `ZEROKEY` or `~/.zero/Signing.json`) and writes `Latest.json`.
3. `node Platform/Zero/Bundle.js` builds `Platform/Dist/Launcher.html`.
4. Push to `main`; the launcher reads `Latest.json` from `main` through the mirrors.

The private signing key is never committed.

## Launcher rules

- Mirrors are untrusted transports; only the ECDSA signature and SHA-256 hashes are trusted.
- No rollbacks; a failed update falls back to the saved release.
- The canvas id must stay `canvas` (the runtime looks it up by that name).
- Music always on, no option.

## Commands

- `node --test Platform/SDK/Backend.js Platform/SDK/Archive.js Platform/SDK/Bundle.js`
- `node Platform/Zero/Bundle.js`

## Console

`Console.js` and `Console.css` are the developer console (press / on the loading screen). Bundle embeds it in `Launcher.html` so it is open during updates, and Prepare bakes the same copy into the release payload. The newer `Version` constant wins and takes over the older instance, so bump `Version` in `Console.js` whenever the console changes. The launcher writes clean PascalCase update lines to `window.Arx`, which the console shows.
