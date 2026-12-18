import { blocked, portDenied } from "./guard.js";
const DROP_REQ = new Set(["host", "connection", "keep-alive", "proxy-connection", "transfer-encoding", "te", "trailer", "upgrade", "content-length", "accept-encoding", "x-forwarded-for", "x-forwarded-proto", "x-forwarded-host", "x-real-ip", "forwarded", "via", "origin-agent-cluster"]);
const DROP_RES = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length", "alt-svc", "nel", "report-to", "reporting-endpoints", "origin-trial", "p3p", "connection-allowlist", "connection-allowlist-report-only", "set-cookie"]);
const SQUEEZE = /^(text\/|application\/(json|javascript|x-javascript|xml|wasm|manifest\+json|ld\+json|x-ndjson)|image\/(svg\+xml|x-icon|vnd\.microsoft\.icon|bmp)|font\/(ttf|otf)|application\/x-font)/i;
export const corsFor = (req, url, env) => {
const o = req.headers.get("origin");
let ok = false;
if (o) { try { ok = new URL(o).host === url.host || String(env && env.ALLOWED_ORIGINS || "").toLowerCase().split(",").map(x => x.trim()).includes(o.toLowerCase()); } catch { } }
return { "access-control-allow-origin": ok ? o : url.origin, "vary": "origin", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS", "access-control-allow-headers": "*", "access-control-expose-headers": "x-cdy-status,x-cdy-text,x-cdy-headers,x-cdy-error,x-cdy-gz", "access-control-max-age": "86400" };
};
const ascii = s => s.replace(/[\u007f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
export const fail = (cors, status, msg) => new Response(msg, { status, headers: { ...cors, "x-cdy-error": String(msg).slice(0, 200).replace(/[^\x20-\x7e]/g, "?") } });
const outHeaders = (h, extra) => {
const o = new Headers();
for (const [k, v] of Object.entries(h || {})) {
const key = k.toLowerCase();
if (DROP_REQ.has(key) || key.startsWith("cf-") || key.startsWith("x-cdy-") || (extra && extra.has(key))) continue;
for (const x of Array.isArray(v) ? v : [v]) try { o.append(k, String(x)); } catch { }
}
return o;
};
export const parseD = (req, url) => { try { const raw = req.headers.get("x-cdy-d"); const d = JSON.parse(raw ? decodeURIComponent(raw) : url.searchParams.get("d") || ""); return d && typeof d === "object" ? d : null; } catch { return null; } };
const safeTarget = (env, href, url, protos) => {
let t;
try { t = new URL(href); } catch { return [null, "bad url"]; }
if (!protos.test(t.protocol)) return [null, "bad protocol"];
if (t.username || t.password) return [null, "credentials in url"];
if (blocked(env, t.hostname, url.hostname)) return [null, "blocked host"];
const port = t.port ? +t.port : /^(https|wss):$/.test(t.protocol) ? 443 : 80;
if (portDenied(env, port)) return [null, "blocked port"];
return [t, ""];
};
export async function edgeFetch(req, env, url, cors) {
const d = parseD(req, url);
if (!d || !d.u) return fail(cors, 400, "bad request");
const [t, why] = safeTarget(env, d.u, url, /^https?:$/);
if (!t) return fail(cors, why === "blocked host" || why === "blocked port" ? 403 : 400, why);
const method = String(d.m || "GET").toUpperCase();
if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(method)) return fail(cors, 400, "bad method");
const body = method === "GET" || method === "HEAD" ? null : req.body;
let r;
try { r = await fetch(t.href, { method, headers: outHeaders(d.h), body, redirect: "manual" }); } catch (e) { return fail(cors, 502, e && e.message || e); }
const h = {};
r.headers.forEach((v, k) => { if (!DROP_RES.has(k)) (h[k] = h[k] || []).push(v); });
const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
if (sc.length) h["set-cookie"] = sc;
if (r.headers.get("cf-mitigated")) h["x-cdy-challenge"] = ["1"];
const nobody = method === "HEAD" || [101, 204, 205, 304].includes(r.status);
const out = { ...cors, "content-type": "application/octet-stream", "cache-control": "no-store", "x-cdy-status": String(r.status), "x-cdy-text": ascii(r.statusText || ""), "x-cdy-headers": ascii(JSON.stringify(h)) };
let payload = nobody ? null : r.body;
if (payload && d.z === "gzip" && r.status !== 206 && SQUEEZE.test(r.headers.get("content-type") || "")) {
payload = payload.pipeThrough(new CompressionStream("gzip"));
out["content-encoding"] = "gzip";
out["x-cdy-gz"] = "1";
}
return new Response(payload, { status: 200, headers: out });
}
export async function edgeSocket(req, env, url, cors) {
const d = parseD(req, url);
if (!d || !d.u) return new Response("bad request", { status: 400 });
const [t, why] = safeTarget(env, d.u, url, /^wss?:$/);
if (!t) return new Response(why, { status: why === "blocked host" || why === "blocked port" ? 403 : 400 });
t.protocol = t.protocol === "wss:" ? "https:" : "http:";
const h = outHeaders(d.h, new Set(["sec-websocket-key", "sec-websocket-version", "sec-websocket-extensions", "sec-websocket-protocol"]));
h.set("Upgrade", "websocket");
const proto = req.headers.get("sec-websocket-protocol");
if (proto) h.set("Sec-WebSocket-Protocol", proto);
let r;
try { r = await fetch(t.href, { headers: h }); } catch (e) { return new Response(String(e && e.message || e), { status: 502 }); }
const up = r.webSocket;
if (!up) return new Response("upstream refused websocket (" + r.status + ")", { status: 502 });
const pair = new WebSocketPair();
const client = pair[0], ws = pair[1];
up.accept();
ws.accept();
const code = c => c === 1000 || (c >= 3000 && c <= 4999) ? c : 1000;
ws.addEventListener("message", e => { try { up.send(e.data); } catch { } });
up.addEventListener("message", e => { try { ws.send(e.data); } catch { } });
ws.addEventListener("close", e => { try { up.close(code(e.code), e.reason); } catch { } });
up.addEventListener("close", e => { try { ws.close(code(e.code), e.reason); } catch { } });
ws.addEventListener("error", () => { try { up.close(1011); } catch { } });
up.addEventListener("error", () => { try { ws.close(1011); } catch { } });
const chosen = r.headers.get("sec-websocket-protocol");
return new Response(null, { status: 101, webSocket: client, headers: chosen ? { "Sec-WebSocket-Protocol": chosen } : {} });
}
