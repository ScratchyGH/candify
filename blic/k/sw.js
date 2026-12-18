importScripts("scram/scramjet.all.js");
const { ScramjetServiceWorker } = $scramjetLoadWorker();
const scramjet = new ScramjetServiceWorker();
const CACHE = "cdy-assets-__CDY_BUILD__";
const CFG = "cdy-cfg";
const DEST = new Set(["script", "style", "font", "image", "worker", "sharedworker"]);
const MAX = 2500;
const bc = new BroadcastChannel("candify-sw");
const stat = { hit: 0, miss: 0, dedupe: 0, stored: 0, queued: 0 };
let cfg = { cache: true, dedupe: true, priority: true, lowConc: 6, quality: "good", lowBandwidth: false };
let cfgReady = null;
let puts = 0;
let active = 0;
const waitQ = [];
const flight = new Map();
const loadCfg = () => cfgReady || (cfgReady = (async () => { try { const r = await (await caches.open(CFG)).match("cfg"); if (r) Object.assign(cfg, await r.json()); } catch { } })());
const lim = () => cfg.lowBandwidth || cfg.quality === "poor" ? 2 : Math.max(2, +cfg.lowConc || 6);
const acquire = () => { if (active < lim()) { active++; return null; } stat.queued++; return new Promise(r => waitQ.push(r)); };
const release = () => { active = Math.max(0, active - 1); while (waitQ.length && active < lim()) { active++; waitQ.shift()(); } };
const report = () => { try { bc.postMessage({ k: "sw", ...stat, active, waiting: waitQ.length }); } catch { } };
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("cdy-assets-") && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener("message", e => {
const d = e.data;
if (!d) return;
if (d.cdy === "cfg") { Object.assign(cfg, d.cfg); cfgReady = Promise.resolve(); e.waitUntil((async () => { await (await caches.open(CFG)).put("cfg", new Response(JSON.stringify(cfg))); })()); }
if (d.cdy === "purge") e.waitUntil(caches.delete(CACHE).then(() => { stat.stored = 0; report(); }));
if (d.cdy === "stats") report();
});
const life = res => {
const cc = (res.headers.get("cache-control") || "").toLowerCase();
if (/no-store|no-cache|private/.test(cc) || res.headers.has("set-cookie") || res.headers.has("vary") && /\*/.test(res.headers.get("vary"))) return 0;
const m = cc.match(/(?:s-)?max-age=(\d+)/);
if (m) return +m[1];
if (cc.includes("immutable")) return 31536000;
const exp = Date.parse(res.headers.get("expires") || "");
return exp ? Math.max(0, (exp - Date.now()) / 1000) : 0;
};
const key = req => req.url + "#" + req.destination;
async function cached(req) {
const c = await caches.open(CACHE);
const hit = await c.match(key(req));
if (!hit) return null;
if (+hit.headers.get("x-cdy-exp") < Date.now()) { c.delete(key(req)); return null; }
return hit;
}
async function store(req, res) {
const ttl = life(res);
if (ttl < 300) return;
const h = new Headers(res.headers);
h.set("x-cdy-exp", String(Date.now() + Math.min(ttl, 604800) * 1000));
const body = await res.blob();
if (body.size > 8 * 1024 * 1024) return;
const c = await caches.open(CACHE);
await c.put(key(req), new Response(body, { status: res.status, statusText: res.statusText, headers: h }));
stat.stored++;
if (++puts % 100 === 0) { const keys = await c.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) await c.delete(k); }
}
async function handle(e) {
const req = e.request;
const cacheable = req.method === "GET" && DEST.has(req.destination) && !req.headers.has("range");
const k = key(req);
if (cacheable && cfg.cache) {
const hit = await cached(req).catch(() => null);
if (hit) { stat.hit++; report(); return hit; }
stat.miss++;
}
if (cacheable && cfg.dedupe) {
const f = flight.get(k);
if (f) { f.n++; stat.dedupe++; return (await f.p).clone(); }
}
const low = cfg.priority && req.destination === "image";
const p = (async () => {
if (low) await acquire();
try { return await scramjet.fetch(e); } finally { if (low) release(); }
})();
let entry;
if (cacheable && cfg.dedupe) {
entry = { p, n: 0 };
flight.set(k, entry);
p.then(() => flight.delete(k), () => flight.delete(k));
}
const res = await p;
if (cacheable && cfg.cache && res && res.status === 200 && life(res) >= 300) e.waitUntil(store(req, res.clone()).catch(() => { }));
report();
return res;
}
self.addEventListener("fetch", e => e.respondWith((async () => {
try {
await loadCfg();
await scramjet.loadConfig();
if (scramjet.route(e)) return await handle(e);
} catch (err) {
if (scramjet.route(e)) return new Response("KandiKane engine error: " + err, { status: 500, headers: { "content-type": "text/plain" } });
}
return fetch(e.request);
})()));
