# Testing

## Automated
```
npm test        unit tests: destination guards, origin and token checks, rate limiter, Wisp packet format, SOCKS5 client
npm run build   builds dist/ and fails if any upstream patch no longer applies
npm run dev     then, in another shell:  npm run itest
```
`npm run itest` starts a real local web server, TCP echo server and SOCKS5 server and checks the running Worker against them: edge relay, cookies, gzip, Range, URL refusal, Wisp over a real socket, the SOCKS5 route, the unconfigured Tor route, the WebSocket echo and rate limiting.

## In the app (Diagnostics page, Alt+Shift+D)
- **Network tests:** edge latency (5 samples), Wisp handshake time, 4 MB edge download throughput, WebSocket round trips.
- **Page load test:** loads any address through the active engine, transport and route in a hidden frame. Run 1, 3 or 5 times; the first is cold and the rest are warm.
- **Live statistics:** requests, failures, average time to first byte, throughput, bytes, cache hits, long-task time, JS heap.
- **Compatibility log:** open YouTube, Google, Reddit, Discord and GitHub and record what you observe for each engine.

## Comparing engines
Switch engine in Settings, keep the same network and transport, and run the same page load test. Results are stored per engine on your device. No results are shipped with the project, and none are claimed here: performance depends on the Cloudflare location you are routed to, the target site and your connection.

## Not covered
Browser compatibility beyond the Chromium-based browsers it was run in has not been verified. Firefox and Safari handle service workers and shared workers differently and may not work. Video playback and complex sign-in flows must be checked per site with the compatibility log.
