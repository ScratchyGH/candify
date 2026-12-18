const CDY = { errors: [], engine: null, versions: (self.CANDIFY && self.CANDIFY.versions) || {} };
const reportError = (src, e) => { CDY.errors.unshift({ t: Date.now(), src, msg: String(e && e.message || e).slice(0, 300) }); if (CDY.errors.length > 40) CDY.errors.length = 40; try { window.dispatchEvent(new Event("cdy-error")); } catch { } };
const ENGINES = {
kandikane: { id: "kandikane", name: "KandiKane", dir: "k/", kind: "scramjet", note: "Primary engine. Scramjet build with Candify patches, a custom service worker (asset cache, request coalescing, image prioritisation) and the KandiKane network router." },
scramjet: { id: "scramjet", name: "Scramjet", dir: "s/", kind: "scramjet", note: "Original Scramjet from the npm package, unmodified, with its stock service worker and default codec." },
ultraviolet: { id: "ultraviolet", name: "Ultraviolet", dir: "u/", kind: "uv", note: "Original Ultraviolet from the npm package, unmodified. Its maintainers have marked it deprecated in favour of Scramjet." }
};
const loadScript = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("failed to load " + src)); document.head.append(s); });
const waitActive = reg => new Promise((res, rej) => {
if (reg.active) return res();
const w = reg.installing || reg.waiting;
if (!w) return rej(new Error("service worker did not install"));
const t = setTimeout(() => rej(new Error("service worker activation timed out")), 15000);
w.addEventListener("statechange", () => { if (w.state === "activated") { clearTimeout(t); res(); } else if (w.state === "redundant") { clearTimeout(t); rej(new Error("service worker failed to install")); } });
});
const register = async eng => { const reg = await navigator.serviceWorker.register(base + eng.dir + "sw.js", { scope: base + eng.dir }); await waitActive(reg); return reg; };
class UVFrame extends EventTarget {
constructor(iframe, eng) { super(); this.iframe = iframe; this.eng = eng; this.last = ""; this.timer = setInterval(() => this.poll(), 700); }
poll() {
if (!this.iframe.isConnected) return clearInterval(this.timer);
let href;
try { href = this.iframe.contentWindow.location.href; } catch { return; }
if (href === this.last || !this.eng.owns(href)) return;
this.last = href;
const ev = new Event("urlchange");
try { ev.url = this.eng.decode(href); } catch { return; }
this.dispatchEvent(ev);
}
go(url) { this.dispatchEvent(new Event("navigate")); this.iframe.src = this.eng.encode(url); }
back() { try { this.iframe.contentWindow.history.back(); } catch { } }
forward() { try { this.iframe.contentWindow.history.forward(); } catch { } }
reload() { try { this.iframe.contentWindow.location.reload(); } catch { this.iframe.src = this.iframe.src; } }
}
async function startScramjet(eng, custom) {
await loadScript(base + eng.dir + "scram/scramjet.all.js");
const { ScramjetController } = $scramjetLoadController();
const prefix = base + eng.dir + "go/";
const files = { wasm: base + eng.dir + "scram/scramjet.wasm.wasm", all: base + eng.dir + "scram/scramjet.all.js", sync: base + eng.dir + "scram/scramjet.sync.js" };
const cfg = { prefix, files };
if (custom) {
cfg.globals = { wrapfn: "$kandikane$wrap", wrappropertybase: "$kandikane__", wrappropertyfn: "$kandikane$prop", cleanrestfn: "$kandikane$clean", importfn: "$kandikane$import", rewritefn: "$kandikane$rewrite", metafn: "$kandikane$meta", setrealmfn: "$kandikane$setrealm", pushsourcemapfn: "$kandikane$pushsourcemap", trysetfn: "$kandikane$tryset", templocid: "$kandikane$temploc", tempunusedid: "$kandikane$tempunused" };
cfg.flags = Object.assign({ sourcemaps: false }, settings.kk);
cfg.codec = {
encode: url => { if (!url) return url; let s = String(url), o = ""; for (let i = 0; i < s.length; i++) o += i % 2 ? String.fromCharCode(s.charCodeAt(i) ^ 3) : s[i]; return encodeURIComponent(o); },
decode: url => { if (!url) return url; let [h, ...q] = String(url).split("?"), s = decodeURIComponent(h), o = ""; for (let i = 0; i < s.length; i++) o += i % 2 ? String.fromCharCode(s.charCodeAt(i) ^ 3) : s[i]; return o + (q.length ? "?" + q.join("?") : ""); }
};
}
const ctl = new ScramjetController(cfg);
await ctl.init();
const reg = await register(eng);
return { id: eng.id, name: eng.name, version: CDY.versions.scramjet, prefix, reg, ctl, encode: u => ctl.encodeUrl(u), decode: h => ctl.decodeUrl(h), owns: h => h.startsWith(location.origin + prefix), createFrame: f => ctl.createFrame(f) };
}
async function startUV(eng) {
await loadScript(base + eng.dir + "uv.bundle.js");
await loadScript(base + eng.dir + "uv.config.js");
const c = self.__uv$config;
const reg = await register(eng);
const inst = { id: eng.id, name: eng.name, version: CDY.versions.ultraviolet, prefix: c.prefix, reg, encode: u => location.origin + c.prefix + c.encodeUrl(u), decode: h => c.decodeUrl(h.slice((location.origin + c.prefix).length)), owns: h => h.startsWith(location.origin + c.prefix), createFrame: f => new UVFrame(f, inst) };
return inst;
}
async function startEngine(id) {
const eng = ENGINES[id];
if (!eng) throw new Error("unknown engine " + id);
if (!("serviceWorker" in navigator)) throw new Error("service workers are unavailable in this browser");
try { return eng.kind === "uv" ? await startUV(eng) : await startScramjet(eng, id === "kandikane"); }
catch (e) { reportError(eng.name, e); throw e; }
}
const postSwConfig = () => {
const eng = CDY.engine;
if (!eng || eng.id !== "kandikane" || !eng.reg || !eng.reg.active) return;
eng.reg.active.postMessage({ cdy: "cfg", cfg: { cache: settings.cache, dedupe: settings.dedupe, priority: settings.priority, lowConc: +settings.lowConc || 6, quality: (CDY.net && CDY.net.q) || "good", lowBandwidth: settings.lowBandwidth === "on" } });
};
