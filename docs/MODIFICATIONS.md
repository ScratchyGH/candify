# Modifications to upstream code

## Unmodified
- Scramjet in `/s/` (copied from `@mercuryworkshop/scramjet` at build time, stock service worker, default codec).
- Ultraviolet in `/u/` (copied from `@titaniumnetwork-dev/ultraviolet`, stock service worker logic; only `uv.config.js` is generated so the paths and prefix match this site).
- libcurl-transport in `transports/libcurl/` and epoxy-transport in `transports/epoxy/`.
- bare-mux.

## KandiKane's copy of Scramjet (`scripts/patches.mjs`)
| Patch | Reason |
| --- | --- |
| Error page title, colours, links and update text rebranded | Identify the engine in error pages and point to this repository |
| IndexedDB name `$scramjet` becomes `$kandikane` with an upgrade hook that creates missing stores | Keeps KandiKane's storage separate from the stock engine's so both can be used on one origin without clashing |
| Guard around `Performance.mark` and `measure` | Proxied pages sometimes pass arguments the browser rejects, which would otherwise throw inside the rewritten code |
| Source map comment removed | Smaller downloads, no 404s for map files |
| Runtime global names set to `$kandikane$...` and an XOR URL codec | Avoids collisions with stock Scramjet and obscures target URLs in the address bar |
| Build fails loudly if any patch no longer matches | A Scramjet upgrade can never silently produce a half-patched engine |

## KandiKane's copy of libcurl-transport (`poolLibcurl`)
Spreads streams across a configurable pool of Wisp sockets, always choosing the least-loaded one, instead of one socket per Wisp URL. The stock copy in `transports/libcurl/` is untouched.

## Original code
`worker/` (edge relay, Wisp server, limiter, SOCKS5 client), `public/net.mjs` (router), `public/k/sw.js` (KandiKane service worker), `public/engines.js`, `public/settings.js`, `public/ui.js`, `public/app.js`. The Wisp server and browser UI descend from Speedster.
