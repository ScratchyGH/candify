const SPOOF_PROFILES = [
["intel620", "Windows laptop: Intel UHD 620, 4 cores, 8 GB, 1366x768", { cores: 4, mem: 8, sw: 1366, sh: 768, gpuV: "Google Inc. (Intel)", gpuR: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)" }],
["irisxe", "Windows laptop: Intel Iris Xe, 8 cores, 8 GB, 1920x1080", { cores: 8, mem: 8, sw: 1920, sh: 1080, gpuV: "Google Inc. (Intel)", gpuR: "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)" }],
["gtx1660", "Windows desktop: NVIDIA GTX 1660, 12 cores, 8 GB, 1920x1080", { cores: 12, mem: 8, sw: 1920, sh: 1080, gpuV: "Google Inc. (NVIDIA)", gpuR: "ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 Direct3D11 vs_5_0 ps_5_0, D3D11)" }],
["rx6600", "Windows desktop: AMD RX 6600, 16 cores, 8 GB, 2560x1440", { cores: 16, mem: 8, sw: 2560, sh: 1440, gpuV: "Google Inc. (AMD)", gpuR: "ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)" }]
];
const sessionSeed = (() => { try { let s = sessionStorage.getItem("cdy:seed"); if (!s) { s = String(crypto.getRandomValues(new Uint32Array(1))[0]); sessionStorage.setItem("cdy:seed", s); } return +s; } catch { return 1234567; } })();
const realUrl = href => { try { return engine && engine.owns(href) ? engine.decode(href) : null; } catch { return null; } };
const normUrl = (u, base) => { try { let a = new URL(u, base); if (engine && engine.owns(a.href)) a = new URL(engine.decode(a.href)); return safeUrl(a.href); } catch { return null; } };
const CDYX = {
open(u, base) { const a = normUrl(u, base); if (a) makeTab(a); },
enc(u, base) { const a = normUrl(u, base); return a && engine ? engine.encode(a) : ""; },
get(id, k, d) { const g = store.get("gm", {}); const v = g[id + ":" + k]; return v === undefined ? d : v; },
set(id, k, v) { const g = store.get("gm", {}); g[id + ":" + k] = v; store.set("gm", g); },
del(id, k) { const g = store.get("gm", {}); delete g[id + ":" + k]; store.set("gm", g); },
async xhr(o) {
const a = normUrl(o.url, o.base);
if (!a || !engine) throw new Error("blocked address");
const init = { method: o.method || "GET", headers: o.headers || {}, credentials: "include" };
if (o.data != null && init.method !== "GET" && init.method !== "HEAD") init.body = o.data;
const r = await fetch(engine.encode(a), init);
const type = o.responseType || "text";
const body = type === "json" ? await r.json() : type === "arraybuffer" ? await r.arrayBuffer() : type === "blob" ? await r.blob() : await r.text();
const hd = []; r.headers.forEach((v, k) => hd.push(k + ": " + v));
return { status: r.status, statusText: r.statusText, finalUrl: a, responseHeaders: hd.join("\r\n"), response: body, responseText: typeof body === "string" ? body : "" };
}
};
self.CDYX = CDYX;
const globRe = g => { if (g === "<all_urls>" || g === "*") return /^https?:\/\//; const m = g.match(/^(\*|https?|file):\/\/(\*|\*\.[^/]+|[^/*]+)(\/.*)?$/); if (m) { const sc = m[1] === "*" ? "https?" : m[1]; let ho = m[2] === "*" ? "[^/]+" : m[2].startsWith("*.") ? "(?:[^/]+\\.)?" + m[2].slice(2).replace(/[.+?^${}()|[\]\\]/g, "\\$&") : m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&"); const pa = (m[3] || "/*").replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*"); return new RegExp("^" + sc + ":\\/\\/" + ho + pa + "$"); } try { return new RegExp("^" + g.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"); } catch { return null; } };
function parseMeta(code) {
const m = code.match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/);
const meta = { name: "", match: [], exclude: [], at: "end" };
if (!m) return meta;
for (const line of m[1].split("\n")) {
const x = line.match(/^\s*\/\/\s*@(\S+)\s+(.*?)\s*$/);
if (!x) continue;
if (x[1] === "name" && !meta.name) meta.name = x[2];
else if (x[1] === "match" || x[1] === "include") meta.match.push(x[2]);
else if (x[1] === "exclude" || x[1] === "exclude-match") meta.exclude.push(x[2]);
else if (x[1] === "run-at") meta.at = x[2].includes("start") ? "start" : "end";
}
return meta;
}
function extMatches(x, url) {
const meta = parseMeta(x.code);
if (meta.exclude.some(g => { const r = globRe(g); return r && r.test(url); })) return null;
if (meta.match.length && !meta.match.some(g => { const r = globRe(g); return r && r.test(url); })) return null;
return meta;
}
function frameCfg(real) {
const s = settings;
const host = new URL(real).hostname;
const p = SPOOF_PROFILES.find(x => x[0] === s.spoofProfile) || SPOOF_PROFILES[0];
const ext = [];
for (const x of s.extensions || []) { if (!x.on) continue; const m = extMatches(x, real); if (m) ext.push({ id: x.id, name: x.name || m.name || "Extension", code: x.code, at: m.at }); }
const c = {
href: real, host,
ad: !!s.adblock,
yt: !!s.adblock && /(^|\.)youtube\.com$/.test(host),
priv: !!s.privacyMode,
spoof: s.spoofMe ? Object.assign({ lang: s.spoofLang || "en-US", seed: sessionSeed, canvas: s.spoofCanvas !== false }, p[2]) : null,
noexit: s.antiExit ? (s.antiExitMode === "block" ? 2 : 1) : 0,
unlock: !!s.unlockPages,
perm: !!s.blockPerms,
noauto: !!s.blockAutoplay,
ext
};
return c;
}
const needsInject = c => c.ad || c.priv || c.spoof || c.noexit || c.unlock || c.perm || c.noauto || c.ext.length;
function cdyPayload(c) {
const w = window, d = document;
if (w.__cdy) return;
Object.defineProperty(w, "__cdy", { value: 1 });
const P = (() => { let x = w; for (let i = 0; i < 10; i++) { try { if (x.CDYX) return x.CDYX; } catch { } if (x === x.parent) break; x = x.parent; } return null; })();
const nat = new WeakMap();
const ots = w.Function.prototype.toString;
const mk = (f, n) => { nat.set(f, "function " + n + "() { [native code] }"); return f; };
const def = (o, k, v) => { try { Object.defineProperty(o, k, { get: mk(() => v, "get " + k), set: undefined, configurable: true, enumerable: true }); } catch { } };
const fn = (o, k, f) => { try { Object.defineProperty(o, k, { value: mk(f, k), writable: true, configurable: true, enumerable: false }); } catch { } };
try { Object.defineProperty(w.Function.prototype, "toString", { value: function toString() { return nat.has(this) ? nat.get(this) : ots.call(this); }, writable: true, configurable: true }); nat.set(w.Function.prototype.toString, "function toString() { [native code] }"); } catch { }
const ready = f => d.readyState === "loading" ? d.addEventListener("DOMContentLoaded", f, { once: true }) : f();
const css = t => { const go = () => { const s = d.createElement("style"); s.textContent = t; (d.head || d.documentElement).append(s); }; d.head || d.documentElement ? go() : ready(go); };
const sec = (on, f) => { if (!on) return; try { f(); } catch (e) { try { w.console.error("[Candify]", e && e.message); } catch { } } };
const N = w.Navigator.prototype;
sec(c.noexit && P, () => {
fn(w, "open", function (u) { if (c.noexit === 1 && u) { try { P.open(String(u), c.href); } catch { } } return null; });
const hit = e => {
const a = e.target && e.target.closest ? e.target.closest("a[target],area[target]") : null;
if (!a) return;
const t = (a.getAttribute("target") || "").toLowerCase();
if (!t || t === "_self" || t === "_parent" || t === "_top") return;
if (t !== "_blank" && w.frames[t]) return;
e.preventDefault();
e.stopImmediatePropagation();
if (c.noexit === 1 && a.href) P.open(a.href, c.href);
};
d.addEventListener("click", hit, true);
d.addEventListener("auxclick", hit, true);
d.addEventListener("submit", e => { const f = e.target; if (f && f.target && /^_blank$/i.test(f.target)) f.target = "_self"; }, true);
});
sec(c.priv || c.spoof, () => {
for (const n of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "RTCSessionDescription"]) def(w, n, undefined);
});
sec(c.priv, () => {
fn(N, "sendBeacon", () => true);
def(N, "getBattery", undefined);
def(N, "connection", undefined);
def(N, "doNotTrack", "1");
def(N, "globalPrivacyControl", true);
def(d, "referrer", "");
try { def(w.HTMLAnchorElement.prototype, "ping", ""); } catch { }
try { fn(w.Geolocation.prototype, "getCurrentPosition", (ok, err) => { if (err) setTimeout(() => err({ code: 1, message: "User denied Geolocation" }), 0); }); fn(w.Geolocation.prototype, "watchPosition", (ok, err) => { if (err) setTimeout(() => err({ code: 1, message: "User denied Geolocation" }), 0); return 0; }); } catch { }
try { if (w.MediaDevices) fn(w.MediaDevices.prototype, "enumerateDevices", () => Promise.resolve([])); } catch { }
ready(() => { const m = d.createElement("meta"); m.name = "referrer"; m.content = "no-referrer"; (d.head || d.documentElement).append(m); });
});
sec(c.perm, () => {
try { if (w.Notification) { def(w.Notification, "permission", "denied"); fn(w.Notification, "requestPermission", () => Promise.resolve("denied")); } } catch { }
try { if (w.Permissions) { const q = w.Permissions.prototype.query; fn(w.Permissions.prototype, "query", function (o) { if (o && /^(notifications|push|geolocation|camera|microphone)$/.test(o.name)) return Promise.resolve({ state: "denied", name: o.name, onchange: null, addEventListener() { }, removeEventListener() { } }); return q.apply(this, arguments); }); } } catch { }
});
sec(c.unlock, () => {
const stop = e => e.stopImmediatePropagation();
for (const t of ["copy", "cut", "paste", "contextmenu", "selectstart", "dragstart"]) { w.addEventListener(t, stop, true); d.addEventListener(t, stop, true); }
css("*:not(input):not(textarea){-webkit-user-select:text!important;user-select:text!important}");
});
sec(c.noauto, () => {
try { const op = w.HTMLMediaElement.prototype.play; fn(w.HTMLMediaElement.prototype, "play", function () { if (!(w.navigator.userActivation && w.navigator.userActivation.hasBeenActive)) return Promise.reject(new w.DOMException("play() blocked until the page is interacted with", "NotAllowedError")); return op.apply(this, arguments); }); } catch { }
});
sec(c.spoof, () => {
const s = c.spoof;
def(N, "hardwareConcurrency", s.cores);
def(N, "deviceMemory", s.mem);
def(N, "platform", "Win32");
def(N, "maxTouchPoints", 0);
def(N, "language", s.lang);
def(N, "languages", Object.freeze([s.lang, s.lang.split("-")[0]]));
const S = w.Screen.prototype;
def(S, "width", s.sw); def(S, "height", s.sh); def(S, "availWidth", s.sw); def(S, "availHeight", s.sh - 40); def(S, "colorDepth", 24); def(S, "pixelDepth", 24);
def(w, "devicePixelRatio", 1);
const gl = pr => { const g = pr.getParameter; fn(pr, "getParameter", function (p) { if (p === 37445) return s.gpuV; if (p === 37446) return s.gpuR; return g.apply(this, arguments); }); };
if (w.WebGLRenderingContext) gl(w.WebGLRenderingContext.prototype);
if (w.WebGL2RenderingContext) gl(w.WebGL2RenderingContext.prototype);
if (s.canvas) {
const nz = im => { const a = im.data; for (let i = 0; i < a.length; i += 4) { const h = Math.imul(i + s.seed, 2654435761) >>> 0; if (h % 211 === 0) a[i + (h >>> 8) % 3] ^= 1; } return im; };
const cp = w.CanvasRenderingContext2D.prototype;
const gid = cp.getImageData;
fn(cp, "getImageData", function () { const r = gid.apply(this, arguments); try { nz(r); } catch { } return r; });
for (const name of ["toDataURL", "toBlob"]) {
const o = w.HTMLCanvasElement.prototype[name];
fn(w.HTMLCanvasElement.prototype, name, function () {
try {
const n = this.width * this.height;
if (n > 0 && n < 4e6) { const t = d.createElement("canvas"); t.width = this.width; t.height = this.height; const x = t.getContext("2d"); x.drawImage(this, 0, 0); const im = gid.call(x, 0, 0, t.width, t.height); nz(im); x.putImageData(im, 0, 0); return o.apply(t, arguments); }
} catch { }
return o.apply(this, arguments);
});
}
if (w.AudioBuffer) {
const gc = w.AudioBuffer.prototype.getChannelData;
const done = new WeakSet();
fn(w.AudioBuffer.prototype, "getChannelData", function () { const r = gc.apply(this, arguments); if (!done.has(r)) { done.add(r); for (let i = 0; i < r.length; i += 997) r[i] += ((Math.imul(i + s.seed, 2654435761) >>> 0) % 7 - 3) * 1e-7; } return r; });
}
}
});
sec(c.ad, () => {
css("ins.adsbygoogle,[id^='google_ads_iframe'],[id^='div-gpt-ad'],iframe[src*='doubleclick.net'],iframe[src*='googlesyndication.com'],iframe[src*='/pagead/'],iframe[id^='aswift_'],[data-ad-slot],[data-ad-client],div[id^='taboola-'],div[class*='taboola'],div[id^='outbrain'],.OUTBRAIN,[data-ad-placeholder],amp-ad,#masthead-ad,ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-banner-promo-renderer,ytd-statement-banner-renderer,ytd-promoted-sparkles-web-renderer,ytd-promoted-video-renderer,ytd-display-ad-renderer,ytd-player-legacy-desktop-watch-ads-renderer,.ytp-ad-overlay-container,#player-ads,ytd-rich-item-renderer:has(ytd-ad-slot-renderer),#google_image_div{display:none!important}");
try { if (!w.adsbygoogle) w.adsbygoogle = { loaded: true, push() { } }; } catch { }
});
sec(c.yt, () => {
const bad = ["adPlacements", "playerAds", "adSlots", "adBreakHeartbeatParams"];
const strip = o => { if (!o || typeof o !== "object") return o; for (const k of bad) if (k in o) { try { o[k] = Array.isArray(o[k]) ? [] : undefined; } catch { } } if (o.playerResponse) strip(o.playerResponse); if (o.response) strip(o.response); return o; };
const jp = w.JSON.parse;
fn(w.JSON, "parse", function () { return strip(jp.apply(this, arguments)); });
try { const rj = w.Response.prototype.json; fn(w.Response.prototype, "json", function () { return rj.apply(this, arguments).then(strip); }); } catch { }
let pr;
try { Object.defineProperty(w, "ytInitialPlayerResponse", { get: () => pr, set: v => { pr = strip(v); }, configurable: true }); } catch { }
setInterval(() => {
const p = d.querySelector(".html5-video-player.ad-showing");
if (!p) return;
const b = d.querySelector(".ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-ad-skip-button-container button");
if (b) b.click();
const v = p.querySelector("video");
if (v && isFinite(v.duration) && v.duration > 0) { v.muted = true; v.currentTime = Math.max(0, v.duration - 0.1); }
}, 300);
});
sec(c.ext.length && P, () => {
const L = new URL(c.href);
const loc = { href: c.href, origin: L.origin, protocol: L.protocol, host: L.host, hostname: L.hostname, port: L.port, pathname: L.pathname, search: L.search, hash: L.hash, toString: () => c.href, assign: u => { w.location.href = P.enc(u, c.href); }, replace: u => { w.location.replace(P.enc(u, c.href)); }, reload: () => w.location.reload() };
const run = x => {
try {
const info = { script: { name: x.name, version: "1" }, scriptHandler: "Candify", version: "1" };
const gm = {
addStyle: t => { const s = d.createElement("style"); s.textContent = t; (d.head || d.documentElement).append(s); return s; },
getValue: (k, v) => P.get(x.id, k, v),
setValue: (k, v) => P.set(x.id, k, v),
deleteValue: k => P.del(x.id, k),
log: (...a) => w.console.log(...a),
openInTab: u => P.open(u, c.href),
xhr: o => { P.xhr({ ...o, base: c.href }).then(r => o.onload && o.onload(r), e => o.onerror && o.onerror({ error: String(e && e.message || e) })); return { abort() { } }; }
};
new w.Function("GM_info", "GM_addStyle", "GM_getValue", "GM_setValue", "GM_deleteValue", "GM_log", "GM_openInTab", "GM_xmlhttpRequest", "unsafeWindow", "location", x.code)(info, gm.addStyle, gm.getValue, gm.setValue, gm.deleteValue, gm.log, gm.openInTab, gm.xhr, w, loc);
} catch (e) { try { w.console.error("[Candify extension " + x.name + "]", e); } catch { } }
};
for (const x of c.ext) x.at === "start" ? run(x) : ready(() => run(x));
});
}
const payloadSrc = "(" + cdyPayload.toString() + ")";
function cdyInject(w) {
let href;
try { href = w.location.href; } catch { return; }
const real = realUrl(href);
if (!real) return;
if (w.__cdy) return;
const c = frameCfg(real);
if (!needsInject(c)) return;
try { w.eval(payloadSrc + "(" + JSON.stringify(c) + ")"); } catch (e) { reportError("inject", e); }
}
function cdyWalk(w, depth) {
let ok = false;
try { ok = !!w.document; } catch { }
if (!ok) return;
cdyInject(w);
if (depth > 4) return;
let n = 0;
try { n = w.frames.length; } catch { }
for (let i = 0; i < n; i++) { try { cdyWalk(w.frames[i], depth + 1); } catch { } }
}
setInterval(() => { if (!engine || !ready) return; for (const t of tabs) { if (isInternal(t.url) || !t.iframe) continue; try { cdyWalk(t.iframe.contentWindow, 0); } catch { } } }, 4);
