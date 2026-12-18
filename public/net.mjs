import LibcurlClient from "./transports/libcurl-k/index.mjs";
const TTL = 15 * 60 * 1000;
const PARAMS = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id", "fbclid", "gclid", "dclid", "msclkid", "mc_eid", "igshid", "yclid", "_hsenc", "_hsmi", "mkt_tok"]);
const TRACKERS = ["google-analytics.com", "googletagmanager.com", "googletagservices.com", "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com", "connect.facebook.net", "scorecardresearch.com", "hotjar.com", "mixpanel.com", "segment.io", "amplitude.com", "fullstory.com", "criteo.com", "criteo.net", "taboola.com", "outbrain.com", "adnxs.com", "quantserve.com", "bat.bing.com", "clarity.ms", "ads-twitter.com", "analytics.tiktok.com", "pixel.facebook.com", "branch.io", "optimizely.com", "newrelic.com", "nr-data.net", "moatads.com", "pubmatic.com", "rubiconproject.com", "openx.net", "casalemedia.com"];
const ADHOSTS = ["adsafeprotected.com", "advertising.com", "amazon-adsystem.com", "smartadserver.com", "2mdn.net", "adform.net", "bidswitch.net", "sharethrough.com", "teads.tv", "yieldmo.com", "media.net", "adsrvr.org", "lijit.com", "sovrn.com", "indexww.com", "tapad.com", "serving-sys.com", "googleads.g.doubleclick.net", "pagead2.googlesyndication.com", "adtechus.com", "exelator.com", "adition.com", "zedo.com", "propellerads.com", "popads.net", "popcash.net", "adsterra.com", "exoclick.com", "juicyads.com", "trafficjunky.net", "mgid.com", "revcontent.com", "bidr.io", "3lift.com", "contextweb.com", "gumgum.com", "triplelift.com", "adcolony.com", "applovin.com", "unityads.unity3d.com", "moatpixel.com", "ads.yahoo.com", "adsymptotic.com", "ad.gt", "smaato.net", "inmobi.com"];
const ADPATH = /\/(pagead\/(?!js\/adsbygoogle)|api\/stats\/ads|ptracking|get_midroll_info|adserver|ad_frame|ads\/ga-audiences)/i;
const hostIn = (h, list) => list.some(x => h === x || h.endsWith("." + x));
const hobj = h => { if (!h) return {}; if (Array.isArray(h)) { const o = {}; for (const [k, v] of h) o[k] = v; return o; } return { ...h }; };
const flat = h => { const o = {}; for (const [k, v] of Object.entries(h || {})) o[k] = Array.isArray(v) ? v : [String(v)]; return o; };
const IDEM = new Set(["GET", "HEAD", "OPTIONS"]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const grade = rtt => rtt < 140 ? "good" : rtt < 380 ? "fair" : "poor";
export default class CandifyNet {
constructor(o = {}) {
this.o = Object.assign({ server: "", endpoints: [], key: "", route: "auto", fallback: true, inner: "libcurl", pool: 6, timeout: 15000, retries: 1, compression: true, lowBandwidth: "auto", privacy: {}, connections: [80, 60, 10] }, o);
this.server = this.o.server ? this.o.server.replace(/\/?$/, "/") : "";
this.ws = this.server.replace(/^http/, "ws");
this.edgeOn = false;
this.caps = null;
this.clients = new Map();
this.health = new Map();
this.avoid = new Map();
this.rtt = 0;
this.quality = "good";
this.ready = false;
this.bc = typeof BroadcastChannel === "function" ? new BroadcastChannel("candify-net") : null;
}
emit(m) { try { this.bc && this.bc.postMessage(m); } catch { } }
async init() {
if (this.server && this.o.route !== "wisp" && this.o.route !== "socks5" && this.o.route !== "tor") {
try { const r = await fetch(this.server + "edge?ping=1", { cache: "no-store", credentials: "omit" }); this.edgeOn = r.ok && !!(await r.json()).candify; } catch { this.edgeOn = false; }
}
if (this.server) { try { const r = await fetch(this.server + "capabilities", { cache: "no-store", credentials: "omit" }); if (r.ok) this.caps = await r.json(); } catch { } }
const first = this.wispHops()[0];
if (first && (!this.edgeOn || this.o.route !== "auto")) await this.client(first.url);
else if (first) this.client(first.url).catch(() => { });
this.ready = true;
this.probe();
this.timer = setInterval(() => this.probe(), 20000);
this.emit({ k: "ready", edge: this.edgeOn, caps: this.caps, chain: this.describe() });
}
meta() { }
describe() { return this.chain().map(h => h.label); }
wispHops() {
const r = this.o.route;
const out = [];
if (r === "socks5" || r === "tor") { if (this.server) out.push({ kind: "wisp", label: r, url: this.ws + "wisp/r-" + r + "/" + (this.o.key ? "k-" + this.o.key + "/" : "") }); return out; }
this.o.endpoints.forEach((u, i) => out.push({ kind: "wisp", label: i ? "wisp:" + (i + 1) : "wisp", url: u }));
if (!out.length && this.server) out.push({ kind: "wisp", label: "wisp", url: this.ws + "wisp/" + (this.o.key ? "k-" + this.o.key + "/" : "") });
return out;
}
chain() {
const r = this.o.route;
const w = this.wispHops();
const e = this.edgeOn && this.server ? [{ kind: "edge", label: "edge" }] : [];
if (r === "edge") return e;
if (r === "wisp" || r === "socks5" || r === "tor") return this.o.fallback && r === "wisp" ? w : w.slice(0, 1);
return this.o.fallback ? [...e, ...w] : e.length ? e : w.slice(0, 1);
}
order(host) {
let c = this.chain();
if (c.length > 1 && c[0].kind === "edge") {
const t = this.avoid.get(host);
if (t && Date.now() - t < TTL) c = [...c.slice(1), c[0]];
else if (t) this.avoid.delete(host);
}
const up = c.filter(h => (this.health.get(h.label) || { down: 0 }).down < Date.now());
return up.length ? up : c;
}
hs(label) { let h = this.health.get(label); if (!h) { h = { fail: 0, down: 0, rtt: 0, ok: 0, bad: 0 }; this.health.set(label, h); } return h; }
good(label, ms) { const h = this.hs(label); h.fail = 0; h.ok++; h.rtt = h.rtt ? h.rtt * 0.7 + ms * 0.3 : ms; }
badHop(label, host, msg) { const h = this.hs(label); h.fail++; h.bad++; if (h.fail >= 3) h.down = Date.now() + 30000; this.emit({ k: "err", route: label, host, msg: String(msg && msg.message || msg).slice(0, 160), t: Date.now() }); }
async probe() {
if (!this.server || !this.edgeOn) return;
const t = performance.now();
try {
const r = await fetch(this.server + "diag/ping", { cache: "no-store", credentials: "omit" });
await r.arrayBuffer();
const ms = performance.now() - t;
this.rtt = this.rtt ? this.rtt * 0.6 + ms * 0.4 : ms;
this.quality = grade(this.rtt);
this.emit({ k: "q", rtt: Math.round(this.rtt), q: this.quality });
} catch { this.emit({ k: "q", rtt: 0, q: "poor" }); }
}
client(url) {
let p = this.clients.get(url);
if (!p) {
p = (async () => {
let c;
if (this.o.inner === "epoxy") { const m = await import("./transports/epoxy/index.mjs"); c = new m.default({ wisp: url }); }
else c = new LibcurlClient({ wisp: url, connections: this.o.connections, pool: this.o.pool });
await c.init();
return c;
})();
p.catch(() => this.clients.delete(url));
this.clients.set(url, p);
}
return p;
}
prep(remote, headers) {
const pv = this.o.privacy || {};
const host = remote.hostname.toLowerCase();
if (pv.trackers && hostIn(host, TRACKERS)) return null;
if (pv.ads && (hostIn(host, ADHOSTS) || ADPATH.test(remote.pathname))) return null;
let url = remote;
if (pv.params && url.search) {
let hit = false;
const u = new URL(url.href);
for (const k of [...u.searchParams.keys()]) if (PARAMS.has(k.toLowerCase())) { u.searchParams.delete(k); hit = true; }
if (hit) url = u;
}
const h = hobj(headers);
if (pv.dnt) h["DNT"] = "1";
if (pv.gpc) h["Sec-GPC"] = "1";
if (this.o.lowBandwidth === "on" || (this.o.lowBandwidth === "auto" && this.quality === "poor")) h["Save-Data"] = "on";
return { url, headers: h };
}
async edgeRequest(remote, method, body, headers, signal) {
const d = JSON.stringify({ u: remote.href, m: method, h: headers, z: this.o.compression ? "gzip" : "" });
const has = body != null && method !== "GET" && method !== "HEAD";
const r = await fetch(this.server + "edge" + (this.o.key ? "?k=" + encodeURIComponent(this.o.key) : ""), { method: has ? "POST" : "GET", body: has ? body : undefined, headers: { "x-cdy-d": encodeURIComponent(d) }, signal, credentials: "omit", cache: "no-store", redirect: "manual" });
const status = r.headers.get("x-cdy-status");
if (!r.ok || !status) throw new Error(r.headers.get("x-cdy-error") || "edge " + r.status);
const h = flat(JSON.parse(r.headers.get("x-cdy-headers") || "{}"));
const challenge = !!h["x-cdy-challenge"];
delete h["x-cdy-challenge"];
const rb = r.body && r.headers.get("x-cdy-gz") === "1" ? r.body.pipeThrough(new DecompressionStream("gzip")) : r.body;
return { challenge, res: { body: rb || new ArrayBuffer(0), headers: h, status: +status, statusText: r.headers.get("x-cdy-text") || "" } };
}
async via(hop, remote, method, body, headers, signal) {
if (hop.kind === "edge") {
const r = await this.edgeRequest(remote, method, body, headers, signal);
if (r.challenge && this.chain().length > 1) throw Object.assign(new Error("challenge"), { challenge: true });
return r.res;
}
return (await this.client(hop.url)).request(remote, method, body, headers, signal);
}
track(res, label, t0, ttfb) {
const done = n => this.emit({ k: "req", route: label, ms: Math.round(performance.now() - t0), ttfb: Math.round(ttfb), bytes: n, status: res.status });
const b = res.body;
if (b && typeof b.pipeThrough === "function") {
let n = 0;
res.body = b.pipeThrough(new TransformStream({ transform(c, ctl) { n += c.byteLength || c.length || 0; ctl.enqueue(c); }, flush() { done(n); } }));
} else done(b && b.byteLength || 0);
return res;
}
async request(remote, method, body, headers, signal) {
const p = this.prep(remote, headers);
if (!p) { this.emit({ k: "blocked" }); return { body: new ArrayBuffer(0), headers: { "content-type": ["text/plain"], "x-candify-blocked": ["1"] }, status: 403, statusText: "Blocked by Candify" }; }
remote = p.url;
headers = p.headers;
if (body != null && method !== "GET" && method !== "HEAD" && typeof body !== "string" && !(body instanceof ArrayBuffer)) body = await new Response(body).arrayBuffer();
const host = remote.hostname;
const hops = this.order(host);
const idem = IDEM.has(method);
let last;
for (const hop of hops) {
const attempts = 1 + (idem ? Math.max(0, +this.o.retries || 0) : 0);
for (let i = 0; i < attempts; i++) {
if (signal && signal.aborted) throw last || new Error("aborted");
const ac = new AbortController();
const onAbort = () => ac.abort();
if (signal) signal.addEventListener("abort", onAbort, { once: true });
const timer = setTimeout(() => ac.abort(new Error("timeout")), +this.o.timeout || 15000);
const t0 = performance.now();
try {
const res = await this.via(hop, remote, method, body, headers, ac.signal);
clearTimeout(timer);
const ttfb = performance.now() - t0;
this.good(hop.label, ttfb);
return this.track(res, hop.label, t0, ttfb);
} catch (e) {
clearTimeout(timer);
last = e;
if (signal && signal.aborted) throw e;
if (hop.kind === "edge") this.avoid.set(host, Date.now());
if (!e.challenge) this.badHop(hop.label, host, e);
if (hop.kind === "edge" || e.challenge) break;
if (i + 1 < attempts) await sleep(150 * 2 ** i);
} finally { if (signal) signal.removeEventListener("abort", onAbort); }
}
if (!this.o.fallback && hops.length) break;
}
throw last || new Error("no route available");
}
connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
const p = this.prep(url, requestHeaders);
if (!p) { setTimeout(() => { onerror("blocked"); onclose(1006, ""); }, 0); return [() => { }, () => { }]; }
requestHeaders = p.headers;
const hops = this.order(url.hostname);
const wisp = hops.find(h => h.kind === "wisp");
let cur = null, done = false, opened = false;
const viaWisp = async () => {
if (!wisp) { done = true; onerror("no route"); onclose(1006, ""); return; }
const c = await this.client(wisp.url);
if (done) return;
cur = c.connect(url, protocols, requestHeaders, (a, b) => { opened = true; onopen(a, b); }, onmessage, (a, b) => { done = true; onclose(a, b); }, onerror);
};
if (hops[0] && hops[0].kind === "edge") {
const ws = new WebSocket(this.ws + "edge?d=" + encodeURIComponent(JSON.stringify({ u: url.href, h: requestHeaders })) + (this.o.key ? "&k=" + encodeURIComponent(this.o.key) : ""), protocols);
ws.binaryType = "arraybuffer";
ws.onopen = () => { opened = true; onopen(ws.protocol); };
ws.onmessage = e => onmessage(e.data);
ws.onclose = e => {
if (done) return;
if (!opened && this.o.fallback && wisp) { this.avoid.set(url.hostname, Date.now()); viaWisp().catch(() => { done = true; onerror("connect failed"); onclose(1006, ""); }); return; }
done = true;
onclose(e.code, e.reason);
};
ws.onerror = () => { if (opened) onerror(""); };
cur = [d => ws.send(d), (c, r) => { try { ws.close(c, r); } catch { ws.close(); } }];
} else viaWisp().catch(() => { if (!done) { done = true; onerror("connect failed"); onclose(1006, ""); } });
return [d => cur && cur[0](d), (c, r) => { done = true; cur && cur[1](c, r); }];
}
}
