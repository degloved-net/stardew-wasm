# Overview

The launcher is one HTML file. On start it reads the signed `Latest.json` through the mirrors (Raw GitHub, Fastly, Jsdelivr, Gcore), checks the ECDSA signature, and downloads only files missing from its IndexedDB cache (keyed by SHA-256). It then boots the game from the cache, so it runs offline through file:// after the first load. The shipped release is embedded as a baseline.

Removed in the restructure: the old index.html, game.js, stardew-valley.html, robots.txt, README and the tools folder. LICENSE is kept.
