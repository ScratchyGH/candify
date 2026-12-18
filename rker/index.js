import { Wisp, Limiter, proxyFor } from "./wisp.js";
import { edgeFetch, edgeSocket, corsFor, fail } from "./edge.js";
import { originOk, tokenOk, take, clientIp } from "./guard.js";
export { Wisp, Limiter };
const VERSION = "1.0.0";
const json = (o, cors, status = 200) => Response.json(o, { status, headers: { ...cors, "cache-control": "no-store" } });
const WISP = /^\/wisp\/((?:(?:r|k)-[A-Za-z0-9_.~-]+\/)*)$/;
const DIRECT = /^\/wisp\/[^/]+:\d+$/;
let chunk = null;
const getChunk = () => { if (!chunk) { chunk = new Uint8Array(65536); for (let i = 0; i < 65536; i += 16384) crypto.getRandomValues(chunk.subarray(i, i + 16384)); } return chunk; };
const wispOpts = seg => {
const o = {};
for (const p of seg.split("/").filter(Boolean)) o[p[0]] = p.slice(2);
return o;
};
async function wisp(req, env, url, direct) {
const ip = clientIp(req);
if (!originOk(req, env, url)) return new Response("forbidden origin", { status: 403 });
let route = "", key = "";
if (!direct) {
const o = wispOpts(WISP.exec(url.pathname)[1]);
route = o.r || "";
key = o.k || "";
}
if (!tokenOk(env, key || url.searchParams.get("k"))) return new Response("unauthorized", { status: 401 });
if (route && route !== "socks5" && route !== "tor") return new Response("unknown route", { status: 400 });
if (route && !proxyFor(env, route)) return new Response("route not configured", { status: 501 });
const lease = await env.LIMITER.get(env.LIMITER.idFromName(ip)).acquire(+env.MAX_SESSIONS_PER_IP || 12, +env.SESSIONS_PER_MIN || 120);
if (!lease) return new Response("too many sessions", { status: 429, headers: { "retry-after": "30" } });
const shards = Math.max(1, +env.SHARDS || 16);
const colo = (req.cf && req.cf.colo) || "x";
const h = new Headers(req.headers);
h.set("x-cdy-ip", ip);
h.set("x-cdy-lease", lease);
h.set("x-cdy-route", route);
h.delete("x-cdy-hop");
return env.WISP.get(env.WISP.idFromName(colo + ":" + Math.floor(Math.random() * shards))).fetch(new Request(req, { headers: h }));
}
async function diag(req, env, url, cors) {
if (url.pathname === "/diag/ping") return json({ t: Date.now(), colo: req.cf && req.cf.colo || null }, cors);
if (!originOk(req, env, url)) return fail(cors, 403, "forbidden origin");
const ip = clientIp(req);
if (url.pathname === "/diag/bytes") {
const max = +env.DIAG_MAX_BYTES || 8388608;
const n = Math.min(max, Math.max(1, Math.floor(+url.searchParams.get("n") || 1048576)));
if (!take("d:" + ip, env, 1 + n / 262144)) return fail(cors, 429, "rate limited");
let sent = 0;
const chunk = getChunk();
const body = new ReadableStream({ pull(c) { const left = n - sent; if (left <= 0) return c.close(); const part = left >= chunk.length ? chunk : chunk.subarray(0, left); c.enqueue(part.slice()); sent += part.length; } });
return new Response(body, { headers: { ...cors, "content-type": "application/octet-stream", "content-length": String(n), "cache-control": "no-store" } });
}
if (url.pathname === "/diag/ws" && (req.headers.get("Upgrade") || "").toLowerCase() === "websocket") {
if (!take("d:" + ip, env, 5)) return fail(cors, 429, "rate limited");
const pair = new WebSocketPair();
const ws = pair[1];
ws.accept();
let n = 0;
ws.addEventListener("message", e => { if (++n > 2000) return ws.close(1008, "limit"); try { ws.send(e.data); } catch { } });
return new Response(null, { status: 101, webSocket: pair[0] });
}
return fail(cors, 404, "not found");
}
export default {
async fetch(req, env) {
const url = new URL(req.url);
const cors = corsFor(req, url, env);
const p = url.pathname;
if (req.method === "OPTIONS" && (p === "/edge" || p.startsWith("/diag/") || p === "/capabilities")) return new Response(null, { status: 204, headers: cors });
const ws = (req.headers.get("Upgrade") || "").toLowerCase() === "websocket";
if (p === "/capabilities") return json({ name: "Candify", version: VERSION, edge: true, wisp: true, compression: ["gzip"], routes: { socks5: !!proxyFor(env, "socks5"), tor: !!proxyFor(env, "tor"), upstream: !!env.UPSTREAM_WISP }, auth: !!env.ACCESS_TOKEN, colo: req.cf && req.cf.colo || null, buffer: 1024 }, cors);
if (p.startsWith("/diag/")) return diag(req, env, url, cors);
if (p === "/edge") {
if (!originOk(req, env, url)) return fail(cors, 403, "forbidden origin");
if (!tokenOk(env, url.searchParams.get("k"))) return fail(cors, 401, "unauthorized");
if (!take("e:" + clientIp(req), env, ws ? 5 : 1)) return fail(cors, 429, "rate limited");
if (!ws && url.searchParams.has("ping")) return json({ candify: true, edge: 1 }, cors);
return ws ? edgeSocket(req, env, url, cors) : edgeFetch(req, env, url, cors);
}
if (p.startsWith("/wisp")) {
if (ws && (WISP.test(p) || DIRECT.test(p))) return wisp(req, env, url, DIRECT.test(p));
if (!ws && (p === "/wisp/" || p === "/wisp")) return json({ name: "Candify Wisp", protocol: "wisp/1", buffer: 1024, edge: true, upstream: !!env.UPSTREAM_WISP, colo: req.cf && req.cf.colo }, cors);
return new Response("Not found", { status: 404 });
}
if (env.ASSETS) return env.ASSETS.fetch(req);
return new Response("Not found", { status: 404 });
}
};
