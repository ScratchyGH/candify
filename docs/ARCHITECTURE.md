# Architecture

```
Browser page (index.html, app.js, ui.js, engines.js)
  |  starts one engine, registers its service worker, sets a bare-mux transport
  v
Engine service worker  --- /k/ KandiKane (patched Scramjet + custom SW)
                       --- /s/ Scramjet (unmodified)
                       --- /u/ Ultraviolet (unmodified)
  |  every proxied request goes to the bare-mux shared worker
  v
Transport (bare-mux worker)  --- KandiKane Net (net.mjs)  --- edge relay  -> /edge
                                                          --- Wisp client -> /wisp/...
                             --- libcurl.js (stock)       --- Wisp client
                             --- Epoxy (stock)            --- Wisp client
  v
Cloudflare Worker (worker/)
  /edge      HTTP and WebSocket relay using Workers fetch()
  /wisp/     Wisp v1 server, one Durable Object per session shard, cloudflare:sockets TCP
  /diag/*    latency, bandwidth and WebSocket echo for the diagnostics page
  /capabilities  which routes this deployment offers
  Limiter DO per client IP: concurrent and per-minute session leases
```

## Why these choices

- **One Worker, static assets bound to it.** Workers Assets serves `dist/`, so the UI, edge relay and Wisp share one origin. That makes same-origin checks meaningful and avoids CORS between the UI and the proxy.
- **Per-engine service worker scopes.** A service worker can only control its own scope. Giving every engine its own directory lets them coexist, keeps their IndexedDB databases separate and lets the originals stay untouched.
- **Page reload to switch engines.** Scramjet builds define the same globals, so two cannot live in one page. Switching sets a preference and reloads; tabs are restored.
- **Edge route first, Wisp second.** The edge route is a single HTTP/2 or HTTP/3 fetch from Cloudflare, so it has no TCP and TLS setup cost in the browser. Its cost is that TLS ends at the Worker. Wisp keeps TLS in the browser, at the price of a TCP and TLS handshake per connection (reduced by pooling). Cloudflare Workers cannot open TCP connections to Cloudflare-proxied hosts, so the edge route also acts as the way into those sites.
- **Real protocol-level optimisations only:** reused Wisp sockets with least-loaded stream placement, gzip of text responses at the edge, Range pass-through for media, service-worker asset cache with TTLs from the origin's cache headers, merging of identical in-flight requests, bounded parallel image fetches, Save-Data signalling, health-aware route ordering and per-host route memory. There is no fake packet minification.
- **No Cloudflare cache sharing.** Proxied responses are never stored in Cloudflare's shared cache, because that would leak one user's content to another.
- **Durable Objects only where state is needed:** Wisp sessions (long-lived sockets) and the per-IP limiter. KV and R2 are not used: there is no configuration or object data that needs them, and adding them unused would be decoration.

## Data stored in the browser

`localStorage` holds settings, bookmarks and tiles. History and tabs move to `sessionStorage` when session cleanup is on. The optional access key lives in `sessionStorage` unless you tick "Remember". IndexedDB holds each engine's own cookie and config stores. The KandiKane service worker keeps an asset cache and its small config in Cache Storage.
