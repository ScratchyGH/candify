# Candify

A browser-based web proxy platform that runs on Cloudflare Workers. Candify is a spinoff and evolution of [Speedster](https://github.com/ScratchyGH/speedster) and is powered by **KandiKane**, an optimised build of Scramjet with its own service worker and network router.

## What you get

- **Three engines, switchable in Settings without a rebuild:** KandiKane (default), original Scramjet and original Ultraviolet. Each has its own service worker scope (`/k/`, `/s/`, `/u/`), its own storage and its own error reporting. The two originals are copied unmodified from npm.
- **Routing:** Cloudflare edge relay, Wisp with end-to-end TLS in the browser, SOCKS5 and Tor backends (when the operator configures them), custom Wisp endpoints such as an InvisiProxy deployment, automatic fallback, retries, timeouts and health tracking.
- **Transports:** KandiKane Net (router), stock libcurl.js, stock Epoxy.
- **Settings that do something:** tab cloaking (about:blank, blob, title, icon, hide tab, blur disguise), tracking protection in the network layer, caching, request merging, image prioritisation, low-bandwidth mode, background tab unloading, session cleanup, routing and endpoint management.
- **Real diagnostics:** live request, latency, throughput and cache statistics, network tests against your own Worker, page-load tests per engine, and a compatibility log that you fill in.

## Deploy

1. Fork or push this repository to GitHub.
2. In Cloudflare, go to Workers and Pages, Create, Import a repository, and pick it.
3. Build command `npm run build`, deploy command `npx wrangler deploy`, root directory `/`.
4. Open the `workers.dev` URL. Durable Objects and static assets are configured in `wrangler.toml`; no extra bindings are needed.

Local development: `npm install`, `npm run dev`, then open `http://localhost:8787`.

### Configuration (Worker variables and secrets)

Plain variables live in `wrangler.toml`. Anything sensitive must be set as a **secret** (`npx wrangler secret put NAME` or the dashboard), never committed.

| Name | Kind | Purpose |
| --- | --- | --- |
| `ACCESS_TOKEN` | secret | If set, clients must supply it (Settings, Network, Access key). Turns the deployment into a private proxy. |
| `SOCKS5_PROXY` | secret | `host:port` or `user:pass@host:port`. Enables the SOCKS5 route. |
| `TOR_PROXY` | secret | A Tor SOCKS endpoint reachable from Cloudflare. Enables the Tor route. |
| `UPSTREAM_WISP` | var | Another Wisp server used when Cloudflare refuses a TCP connection (for example sites behind Cloudflare). |
| `ALLOWED_ORIGINS` | var | Extra origins allowed to use this Worker. Same-origin is always allowed. |
| `ALLOWED_HOSTS` / `BLOCKED_HOSTS` | var | Destination allow and deny lists (domains match subdomains). |
| `DENIED_PORTS` | var | Replaces the default deny list (SSH, SMTP, databases and similar). |
| `MAX_SESSIONS_PER_IP`, `SESSIONS_PER_MIN`, `MAX_STREAMS`, `RATE_BURST`, `RATE_PER_MIN` | var | Abuse limits. |
| `ALLOW_PRIVATE`, `ALLOW_NO_ORIGIN` | var | Testing only. Never set in production. |

## What needs more than a browser

| Capability | Browser alone | Needs |
| --- | --- | --- |
| Page rewriting, service workers, in-browser TLS | yes | nothing |
| Edge relay, Wisp server, rate limits | no | the Cloudflare Worker in this repo |
| SOCKS5 | no | a SOCKS5 server you operate |
| Tor | no | a Tor SOCKS endpoint reachable from Cloudflare (Workers cannot reach Cloudflare-proxied or private addresses) |
| InvisiProxy | no | a Node.js host running InvisiProxy; add its `/wisp/` URL in Settings |
| Sites behind Cloudflare via raw TCP | no | `UPSTREAM_WISP` (the edge route handles most of them without it) |

## Documentation

- `docs/ARCHITECTURE.md`: how the pieces fit and why.
- `docs/MODIFICATIONS.md`: every change made to upstream code, and the reasons.
- `docs/SECURITY.md`: threat model, protections, and honest limits.
- `docs/TESTING.md`: what is tested, how to run it, and what is deliberately left for you to measure.
- `NOTICE.md`: licences and attribution.

## Licence

AGPL-3.0-only. See `LICENSE` and `NOTICE.md`.
