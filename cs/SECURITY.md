# Security

## What the Worker enforces
- **Destination restrictions:** loopback, private, link-local, carrier-grade NAT, multicast and documentation ranges are refused, including numeric tricks such as `2130706433`, `0x7f.1` and IPv4-mapped IPv6. Single-label and internal-looking names are refused. The Worker's own hostname is refused.
- **Port deny list:** SSH, Telnet, SMTP and mail ports, SMB, RDP, VNC and common database ports are refused by default (`DENIED_PORTS` replaces the list).
- **Allow and deny lists:** `ALLOWED_HOSTS` and `BLOCKED_HOSTS`.
- **URL rules on the edge route:** http and https only, no credentials in the URL, redirects are never followed by the Worker (the engine re-requests each hop, so every hop is validated again).
- **Origin check:** requests must come from the same origin or one in `ALLOWED_ORIGINS`. This stops other websites from using your Worker through a visitor's browser. It does not stop non-browser clients, which can forge headers.
- **Access token:** set `ACCESS_TOKEN` to make the deployment private. Comparison is constant-time.
- **Rate limits:** token bucket per client IP on the edge route (best effort per Worker isolate) and a Durable Object lease per client IP for Wisp sessions (concurrent and per-minute), plus a per-session stream cap.
- **CORS:** only the same origin or `ALLOWED_ORIGINS` is echoed, never `*`.

## What it cannot do
- Candify deployed without `ACCESS_TOKEN` is reachable by anyone who finds the URL. The limits above reduce abuse but cannot make a public proxy safe from misuse. Set a token if the deployment is for you and your friends.
- Rate limiting on the edge route is per isolate, so a determined client spread across many colos can exceed it.
- Resolved IPs are not re-checked after DNS. Cloudflare itself blocks Worker connections to private ranges, which is the backstop.

## Privacy
- **Edge route:** the Worker sees full requests and responses in plain form. Whoever operates the Worker can read them. Cloudflare also sees them.
- **Wisp, SOCKS5 and Tor routes:** TLS runs inside your browser, so the Worker, a SOCKS5 server or Tor exit sees only encrypted bytes plus the destination host and port. A SOCKS5 or Tor route never falls back to a direct connection.
- **Third-party Wisp endpoints** (for example an InvisiProxy host) can log the destinations you visit.
- Candify does not keep server-side logs of its own. Cloudflare's observability is enabled in `wrangler.toml`; turn it off if you do not want request metadata retained.
- Tracking protection only covers requests that go through KandiKane Net. It cannot defend against fingerprinting inside the page.
- Tab disguises change this page only. A browser extension, history or the operating system can still reveal what is open.

## Secrets and configuration
No keys or tokens are in the repository or the frontend. Worker secrets are set in Cloudflare. The optional access key is typed by the user and kept in `sessionStorage` unless "Remember" is ticked.

## Dependencies
CI runs `npm audit` on every push. Dependabot is enabled for npm and GitHub Actions. Ultraviolet's maintainers have marked it deprecated; it is included unmodified because it was requested as an alternative engine.
