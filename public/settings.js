const $ = s => document.querySelector(s);
const base = new URL("./", location.href).pathname;
const CLOAKS = [
["Google Classroom", "Google Classroom|https://www.google.com/s2/favicons?domain=classroom.google.com&sz=64"],
["Google Drive", "My Drive - Google Drive|https://www.google.com/s2/favicons?domain=drive.google.com&sz=64"],
["Google Docs", "Google Docs|https://www.google.com/s2/favicons?domain=docs.google.com&sz=64"],
["Schoology", "Home | Schoology|https://www.google.com/s2/favicons?domain=app.schoology.com&sz=64"],
["Canvas", "Dashboard|https://www.google.com/s2/favicons?domain=instructure.com&sz=64"],
["Khan Academy", "Khan Academy|https://www.google.com/s2/favicons?domain=khanacademy.org&sz=64"]
];
const DEFAULTS = {
engine: "auto", searchEngine: "https://duckduckgo.com/?q=%s", bar: true,
launch: "none", hideTab: false, tabTitle: "", tabIcon: "", cloak: "", blurCloak: false, blurPreset: CLOAKS[0][1], blankOnBlur: false, panic: "", panicUrl: "https://classroom.google.com/", sessionOnly: false, disguises: [],
dnt: false, gpc: false, stripParams: false, blockTrackers: false,
extensions: [], adblock: false, privacyMode: false, spoofMe: false, spoofProfile: "intel620", spoofLang: "en-US", spoofCanvas: true, antiExit: true, antiExitMode: "tab", unlockPages: false, blockPerms: true, blockAutoplay: false, pageTitle: false,
cache: true, dedupe: true, priority: true, lowConc: 6, compression: true, pool: 6, lowBandwidth: "auto", freeze: 0, gpu: false,
route: "auto", fallback: true, timeout: 15, retries: 1, transport: "kandikane", inner: "libcurl", server: "", endpoints: [], endpoint: "default",
kk: { allowInvalidJs: true, captureErrors: true, allowFailedIntercepts: true }
};
const clone = o => JSON.parse(JSON.stringify(o));
const VOLATILE = new Set(["history", "tabs"]);
const store = {
box(k) { try { return VOLATILE.has(k) && settings.sessionOnly ? sessionStorage : localStorage; } catch { return localStorage; } },
get(k, d) { try { const v = this.box(k).getItem("cdy:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
set(k, v) { try { this.box(k).setItem("cdy:" + k, JSON.stringify(v)); } catch { } }
};
const settings = (() => { let s = {}; try { s = JSON.parse(localStorage.getItem("cdy:settings") || "{}") || {}; } catch { } const o = Object.assign(clone(DEFAULTS), s); o.kk = Object.assign(clone(DEFAULTS.kk), s.kk || {}); return o; })();
const saveSettings = () => { try { localStorage.setItem("cdy:settings", JSON.stringify(settings)); } catch { } };
const secret = {
get() { try { return sessionStorage.getItem("cdy:key") || localStorage.getItem("cdy:key") || ""; } catch { return ""; } },
set(v, remember) { try { sessionStorage.removeItem("cdy:key"); localStorage.removeItem("cdy:key"); if (!v) return; (remember ? localStorage : sessionStorage).setItem("cdy:key", v); } catch { } },
remembered() { try { return !!localStorage.getItem("cdy:key"); } catch { return false; } }
};
const isLocal = h => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(h);
const cleanServer = u => {
try {
const x = new URL(String(u).trim());
if (!/^https?:$/.test(x.protocol) || x.username || x.password) return "";
if (x.protocol === "http:" && !isLocal(x.hostname)) return "";
return x.origin + "/";
} catch { return ""; }
};
const cleanWisp = u => {
try {
const x = new URL(String(u).trim());
if (!/^wss?:$/.test(x.protocol) || x.username || x.password) return "";
if (x.protocol === "ws:" && !isLocal(x.hostname)) return "";
x.hash = "";
let s = x.href;
if (!s.endsWith("/")) s += "/";
return s;
} catch { return ""; }
};
const serverBase = () => cleanServer(settings.server) || location.origin + base.replace(/\/$/, "") + "/";
const wsOf = u => u.replace(/^http/, "ws");
const defaultWisp = () => { const o = new URL(serverBase()); return wsOf(o.origin) + "/wisp/" + (secret.get() ? "k-" + secret.get().replace(/[^A-Za-z0-9_.~-]/g, "") + "/" : ""); };
const endpointsFor = () => {
const list = (settings.endpoints || []).map(e => cleanWisp(e.url)).filter(Boolean);
const sel = settings.endpoint !== "default" ? cleanWisp((settings.endpoints[+settings.endpoint] || {}).url) : "";
const def = defaultWisp();
const out = [];
if (sel) out.push(sel);
out.push(def);
for (const u of list) if (!out.includes(u)) out.push(u);
return out;
};
const netOptions = () => ({ server: serverBase(), endpoints: endpointsFor(), key: secret.get().replace(/[^A-Za-z0-9_.~-]/g, ""), route: settings.route, fallback: settings.fallback, inner: settings.inner, pool: +settings.pool || 6, timeout: (+settings.timeout || 15) * 1000, retries: +settings.retries || 0, compression: settings.compression, lowBandwidth: settings.lowBandwidth, privacy: { dnt: settings.dnt || settings.privacyMode, gpc: settings.gpc || settings.privacyMode, params: settings.stripParams || settings.privacyMode, trackers: settings.blockTrackers || settings.adblock || settings.privacyMode, ads: settings.adblock } });
