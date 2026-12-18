const h = (tag, props, ...kids) => {
const e = document.createElement(tag);
for (const [k, v] of Object.entries(props || {})) { if (k === "class") e.className = v; else if (k.startsWith("on")) e[k] = v; else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v); }
for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
return e;
};
const SEARCH = [["https://duckduckgo.com/?q=%s", "DuckDuckGo"], ["https://www.google.com/search?q=%s", "Google"], ["https://www.bing.com/search?q=%s", "Bing"], ["https://search.brave.com/search?q=%s", "Brave Search"], ["https://www.startpage.com/do/search?q=%s", "Startpage"]];
const okHttp = v => { try { return /^https?:$/.test(new URL(v).protocol); } catch { return false; } };
let pending = false;
let netTimer;
const applyNet = () => { clearTimeout(netTimer); netTimer = setTimeout(() => { if (ready) setTransport().catch(e => toast("Network settings failed: " + (e && e.message || e))); }, 250); };
const cloakOptions = () => [["", "None"], ...CLOAKS.map(c => [c[1], c[0]]), ...(settings.disguises || []).map(d => [d.title + "|" + d.icon, d.name + " (custom)"])];
const SECTIONS = [
{ id: "general", name: "General", items: [
{ k: "searchEngine", t: "select", label: "Search engine", opts: SEARCH },
{ k: "bar", t: "toggle", label: "Show bookmarks bar", live: () => renderBookmarks() },
{ k: "launch", t: "select", label: "When Candify opens", opts: [["none", "Open normally"], ["blank", "Reopen inside about:blank"], ["blob", "Reopen inside a blob page"]], help: "Both options open a new window and send this tab to the panic URL, so pop-ups must be allowed." }
] },
{ id: "privacy", name: "Privacy and tabs", items: [
{ t: "head", label: "Tab appearance" },
{ k: "hideTab", t: "toggle", label: "Hide tab", help: "Replaces the tab title with an invisible character and the icon with a blank pixel.", live: applyCloak },
{ k: "tabTitle", t: "text", label: "Tab title", ph: "Use the page title", live: applyCloak },
{ k: "tabIcon", t: "text", label: "Tab icon URL", ph: "https://example.com/favicon.ico", check: v => !v || okHttp(v) || /^data:image\//.test(v), live: applyCloak },
{ k: "cloak", t: "select", label: "Disguise preset", optsFn: cloakOptions, live: applyCloak },
{ t: "disguises" },
{ k: "blurCloak", t: "toggle", label: "Switch to a disguise when this window loses focus", live: applyCloak, help: "Uses the preset below while another window has focus." },
{ k: "blurPreset", t: "select", label: "Disguise used while unfocused", optsFn: cloakOptions, live: applyCloak },
{ k: "blankOnBlur", t: "toggle", label: "Cover the page with a blank sheet while unfocused" },
{ t: "head", label: "Launch and exit" },
{ k: "panic", t: "key", label: "Panic key", help: "Press a key. Backspace clears it." },
{ k: "panicUrl", t: "text", label: "Panic URL", ph: "https://classroom.google.com/", check: okHttp },
{ k: "sessionOnly", t: "toggle", label: "Session cleanup: forget everything when the browser session ends", help: "History and open tabs live in session storage, and cookies and site data are wiped when a new browser session starts. Browsers do not allow reliable cleanup during unload, so the wipe happens at the next start." },
{ t: "head", label: "Tracking protection" },
{ k: "dnt", t: "toggle", label: "Send Do Not Track", net: true },
{ k: "gpc", t: "toggle", label: "Send Global Privacy Control", net: true },
{ k: "stripParams", t: "toggle", label: "Strip tracking parameters (utm_*, fbclid, gclid and similar)", net: true },
{ k: "blockTrackers", t: "toggle", label: "Block known tracker and ad hosts", net: true, help: "A built-in host list, refused inside the network layer. These four options only apply when the transport below is KandiKane Net." },
{ t: "head", label: "Browsing data" },
{ t: "buttons", items: [["Clear history", () => clearData("history")], ["Clear cache", () => clearData("cache")], ["Clear cookies and site data", () => confirm("Clear cookies and site data for every proxied site?") && clearData("site")], ["Clear everything", () => confirm("Reset Candify? This removes settings, bookmarks, history, cookies and site data.") && clearData("all")]] },
{ t: "note", text: "Limits: a web page cannot change the browser's own tab strip, history list, or extensions. Tab title and icon changes only affect this page. Blocking and parameter stripping only cover requests that go through the KandiKane transport." }
] },
{ id: "performance", name: "Performance", items: [
{ t: "note", text: "Options marked KandiKane run inside the KandiKane service worker and do nothing on the other engines." },
{ k: "cache", t: "toggle", label: "Aggressive asset caching (KandiKane)", sw: true, help: "Stores scripts, styles, fonts and images that the server marks cacheable for five minutes or longer." },
{ k: "dedupe", t: "toggle", label: "Merge identical in-flight requests (KandiKane)", sw: true },
{ k: "priority", t: "toggle", label: "Prioritise scripts and styles over images (KandiKane)", sw: true, help: "Images wait in a queue so critical resources get the connection first." },
{ k: "lowConc", t: "range", label: "Parallel image requests (KandiKane)", min: 2, max: 16, sw: true },
{ k: "compression", t: "toggle", label: "Compress text responses on the edge route", net: true, help: "The Worker gzips text, JSON, JavaScript and SVG before sending them to your browser. Media is left alone." },
{ k: "pool", t: "range", label: "Reused Wisp connections", min: 1, max: 12, net: true, help: "How many long-lived Wisp sockets requests are spread over. Higher helps parallel loads, lower saves memory." },
{ k: "lowBandwidth", t: "select", label: "Low-bandwidth mode", opts: [["off", "Off"], ["auto", "Automatic (when edge latency is poor)"], ["on", "Always on"]], net: true, sw: true, help: "Sends Save-Data to sites and limits parallel image requests to two." },
{ k: "freeze", t: "select", label: "Free memory from background tabs", opts: [["0", "Never"], ["2", "After 2 minutes"], ["5", "After 5 minutes"], ["10", "After 10 minutes"], ["30", "After 30 minutes"]], num: true, help: "Unloads the page and reloads it when you return to the tab." },
{ k: "gpu", t: "toggle", label: "GPU layer promotion for page frames", live: applyAll, help: "Adds a CSS compositing hint to the frames. Browsers decide whether to use hardware acceleration; this only nudges them." },
{ t: "link", label: "Open performance diagnostics", go: () => { closeSettings(); openInternal(DIAG); } }
] },
{ id: "network", name: "Network", items: [
{ k: "route", t: "select", label: "Routing", net: true, opts: [["auto", "Automatic: Cloudflare edge first, Wisp fallback"], ["edge", "Cloudflare edge only (fastest, TLS ends at your Worker)"], ["wisp", "Wisp only (end-to-end TLS in the browser)"], ["socks5", "Through the Worker's SOCKS5 backend"], ["tor", "Through the Worker's Tor backend"]], help: "SOCKS5 and Tor need a proxy that the Worker operator has configured, and Tor needs a Tor SOCKS endpoint reachable from Cloudflare. Neither can run inside a browser alone. Those two routes never fall back to a direct connection." },
{ t: "caps" },
{ k: "fallback", t: "toggle", label: "Automatic fallback to the next route", net: true },
{ k: "timeout", t: "range", label: "Connection timeout (seconds)", min: 5, max: 60, net: true },
{ k: "retries", t: "range", label: "Retry limit for safe requests", min: 0, max: 4, net: true },
{ k: "transport", t: "select", label: "Bare-Mux transport", net: true, opts: [["kandikane", "KandiKane Net (router, metrics, privacy filters)"], ["libcurl", "libcurl.js (stock)"], ["epoxy", "Epoxy (stock)"]], help: "Stock transports speak Wisp only, so edge routing, fallback, metrics and tracking protection are unavailable with them." },
{ k: "inner", t: "select", label: "KandiKane Wisp client", net: true, opts: [["libcurl", "libcurl.js (pooled)"], ["epoxy", "Epoxy"]] },
{ k: "server", t: "text", label: "Candify server URL", ph: "Blank uses this site", net: true, check: v => !v || !!cleanServer(v), help: "Another Candify deployment to use for edge, Wisp and diagnostics. Its operator must list this site in ALLOWED_ORIGINS." },
{ t: "key2" },
{ t: "endpoints" },
{ t: "note", text: "DNS: the Wisp server and the Worker resolve names on the network side. Browsers cannot choose a resolver for proxied traffic, so there is no DNS setting here." },
{ t: "nettest" }
] },
{ id: "engines", name: "Engines", items: [
{ k: "engine", t: "select", label: "Engine", reload: true, opts: [["auto", "Automatic (first one that starts)"], ["kandikane", "KandiKane"], ["scramjet", "Scramjet (original)"], ["ultraviolet", "Ultraviolet (original)"]], help: "Switching reloads Candify. Tabs are restored." },
{ t: "engines" },
{ t: "head", label: "KandiKane engine flags" },
{ k: "kk.captureErrors", t: "toggle", label: "Capture script errors inside proxied pages", reload: true },
{ k: "kk.allowInvalidJs", t: "toggle", label: "Pass through scripts the rewriter cannot parse", reload: true },
{ k: "kk.allowFailedIntercepts", t: "toggle", label: "Continue when an intercept fails", reload: true },
{ t: "buttons", items: [["Restore default engine settings", () => { for (const k of ["engine", "kk", "cache", "dedupe", "priority", "lowConc"]) settings[k] = clone(DEFAULTS[k]); saveSettings(); toast("Defaults restored. Reloading..."); setTimeout(() => location.reload(), 500); }], ["Open diagnostics", () => { closeSettings(); openInternal(DIAG); }]] }
] },
{ id: "ext", name: "Extensions", items: [
{ t: "note", text: "Import a userscript (.js or .user.js). Candify reads the // ==UserScript== header for @name, @match, @include, @exclude and @run-at, and supports GM_addStyle, GM_getValue, GM_setValue, GM_deleteValue, GM_log, GM_openInTab and GM_xmlhttpRequest. Scripts run on pages you load after adding them." },
{ t: "ext" }
] },
{ id: "adblock", name: "Ad-Blocker", items: [
{ k: "adblock", t: "toggle", label: "Block ads on every site", net: true, help: "Refuses ad and ad-tech requests in the network layer, hides ad containers, and on YouTube strips ad data from player responses and skips ads that still start." },
{ t: "note", text: "Anti-adblock scripts exist and can notice a blocker, so Candify cannot promise it is undetectable. Ad containers are hidden by specific selectors rather than common bait class names, which avoids the simplest detection tricks. YouTube changes its ad delivery often, so ad blocking there can stop working until it is updated. Request blocking needs the KandiKane Net transport. Applies to pages loaded after you change it." }
] },
{ id: "privacymode", name: "Privacy Mode", items: [
{ k: "privacyMode", t: "toggle", label: "Privacy Mode", net: true, help: "Turns on Do Not Track, Global Privacy Control, tracking-parameter stripping and the tracker host blocklist, and inside pages: stops sendBeacon and link pings, hides the referrer and sends none, denies geolocation, hides battery, network and device-list information, and removes WebRTC." },
{ t: "note", text: "Applies to pages loaded after you change it. Tracker blocking needs the KandiKane Net transport." }
] },
{ id: "spoofme", name: "SpoofMe", items: [
{ k: "spoofMe", t: "toggle", label: "SpoofMe", help: "Presents a different hardware profile to websites and adds small fixed noise to canvas and audio fingerprints. It also removes WebRTC so your network addresses cannot leak." },
{ k: "spoofProfile", t: "select", label: "Hardware profile", opts: SPOOF_PROFILES.map(p => [p[0], p[1]]), help: "CPU cores, memory, screen size, graphics vendor and renderer, touch support and platform are reported as this machine." },
{ k: "spoofLang", t: "select", label: "Language reported to sites", opts: [["en-US", "English (US)"], ["en-GB", "English (UK)"], ["de-DE", "Deutsch"], ["fr-FR", "Français"], ["es-ES", "Español"]] },
{ k: "spoofCanvas", t: "toggle", label: "Canvas and audio fingerprint noise" },
{ t: "note", text: "Your IP address: websites never see your real IPv4 or IPv6 address through Candify, they see the server that makes the request (Cloudflare for the edge route, the Wisp server for Wisp). A page cannot fake an IP address, so Candify does not pretend to. WebRTC is the one way a page could learn your real address, and SpoofMe and Privacy Mode both remove it. For a different exit address use the SOCKS5 or Tor route under Network. Your browser version string is left as it is because the request headers carry it too and a mismatch is easier to detect than the real value. Applies to pages loaded after you change it." }
] },
{ id: "antiexit", name: "AntiExit", items: [
{ k: "antiExit", t: "toggle", label: "AntiExit: sites cannot open tabs outside Candify", help: "Stops window.open and links or forms that target a new tab or window from leaving Candify." },
{ k: "antiExitMode", t: "select", label: "When a site tries to open a new tab", opts: [["tab", "Open it as a Candify tab"], ["block", "Block it"]] },
{ t: "note", text: "Applies to pages loaded after you change it." }
] },
{ id: "pagetools", name: "Page tools", items: [
{ k: "pageTitle", t: "toggle", label: "Show the site's name in the browser tab", live: () => syncChrome(), help: "Off by default: the browser tab always says Candify (or your disguise)." },
{ k: "unlockPages", t: "toggle", label: "Unlock copy, paste, text selection and right click", help: "Overrides pages that block them." },
{ k: "blockPerms", t: "toggle", label: "Deny notification, location, camera and microphone permission prompts" },
{ k: "blockAutoplay", t: "toggle", label: "Block media from playing until you interact with the page" },
{ t: "note", text: "Applies to pages loaded after you change it." }
] },
{ id: "shortcuts", name: "Shortcuts", items: [{ t: "shortcuts" }] },
{ id: "about", name: "About", items: [{ t: "about" }] }
];
const getv = k => k.split(".").reduce((o, p) => o && o[p], settings);
const setv = (k, v) => { const p = k.split("."); const last = p.pop(); let o = settings; for (const x of p) o = o[x]; o[last] = v; };
let current = "general";
function banner() { return h("div", { class: "reload-note" }, "Reload Candify to apply this change. ", h("button", { class: "btn ghost", onclick: () => location.reload() }, "Reload now")); }
function control(it, pane) {
const done = v => {
if (it.check && !it.check(v)) { toast("That value is not valid"); return false; }
setv(it.k, v);
saveSettings();
if (it.live) it.live();
if (it.net) applyNet();
if (it.sw) postSwConfig();
if (it.reload && !pane.querySelector(".reload-note")) pane.prepend(banner());
return true;
};
const val = getv(it.k);
if (it.t === "toggle") return h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!val, onchange: e => done(e.target.checked) }), it.label, it.help && h("small", {}, it.help));
if (it.t === "select") {
const opts = it.optsFn ? it.optsFn() : it.opts;
const s = h("select", { onchange: e => done(it.num ? +e.target.value : e.target.value) }, opts.map(o => h("option", { value: o[0], selected: String(o[0]) === String(val) }, o[1])));
return h("label", {}, it.label, s, it.help && h("small", {}, it.help));
}
if (it.t === "text") { const i = h("input", { value: val || "", placeholder: it.ph || "", spellcheck: "false", onchange: e => { const v = e.target.value.trim(); if (!done(v)) e.target.value = val || ""; } }); return h("label", {}, it.label, i, it.help && h("small", {}, it.help)); }
if (it.t === "range") { const out = h("b", {}, String(val)); const i = h("input", { type: "range", min: it.min, max: it.max, value: val, oninput: e => { out.textContent = e.target.value; }, onchange: e => done(+e.target.value) }); return h("label", { class: "range" }, h("span", {}, it.label, " ", out), i, it.help && h("small", {}, it.help)); }
if (it.t === "key") { const i = h("input", { value: val || "", readonly: true, placeholder: "Press a key" }); i.addEventListener("keydown", e => { e.preventDefault(); e.stopPropagation(); const v = e.key === "Backspace" || e.key === "Escape" ? "" : e.key; i.value = v; done(v); }, true); return h("label", {}, it.label, i, it.help && h("small", {}, it.help)); }
}
function render(pane, id) {
pane.innerHTML = "";
const sec = SECTIONS.find(s => s.id === id);
pane.append(h("h3", {}, sec.name));
const again = () => render(pane, id);
for (const it of sec.items) {
if (it.k) pane.append(control(it, pane));
else if (it.t === "head") pane.append(h("h4", {}, it.label));
else if (it.t === "note") pane.append(h("p", { class: "note" }, it.text));
else if (it.t === "link") pane.append(h("button", { class: "btn ghost", onclick: it.go }, it.label));
else if (it.t === "buttons") pane.append(h("div", { class: "row wrap" }, it.items.map(b => h("button", { class: "btn ghost", onclick: b[1] }, b[0]))));
else if (it.t === "ext") pane.append(extEditor(again));
else if (it.t === "disguises") pane.append(disguiseEditor(again));
else if (it.t === "endpoints") pane.append(endpointEditor(again));
else if (it.t === "key2") pane.append(keyEditor());
else if (it.t === "caps") pane.append(h("p", { class: "note", id: "caps-note" }, capsText()));
else if (it.t === "nettest") pane.append(h("div", {}, h("button", { class: "btn", onclick: () => { closeSettings(); openInternal(DIAG); setTimeout(runNetTests, 300); } }, "Run network tests"), h("small", { class: "hint" }, " Opens diagnostics and measures this connection.")));
else if (it.t === "engines") pane.append(engineCards());
else if (it.t === "shortcuts") pane.append(shortcutTable());
else if (it.t === "about") pane.append(aboutBox());
}
}
function extEditor(again) {
const box = h("div", { class: "group" });
const list = settings.extensions || (settings.extensions = []);
const name = h("input", { placeholder: "Name (optional)", spellcheck: "false" });
const code = h("textarea", { rows: "8", placeholder: "Paste userscript code here", spellcheck: "false" });
const add = (nm, src) => { if (!src.trim()) return toast("Paste or choose some code first"); const m = parseMeta(src); list.push({ id: "x" + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name: (nm || m.name || "Extension " + (list.length + 1)).slice(0, 60), code: src, on: true }); saveSettings(); toast("Extension added"); again(); };
const file = h("input", { type: "file", accept: ".js,.txt", style: "display:none", onchange: async e => { const f = e.target.files[0]; if (!f) return; add(name.value.trim() || f.name.replace(/\.user\.js$|\.js$/i, ""), await f.text()); } });
box.append(h("h4", {}, "Add an extension"), h("label", {}, "Name", name), h("label", {}, "Code", code), h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: () => add(name.value.trim(), code.value) }, "Add"), h("button", { class: "btn ghost", onclick: () => file.click() }, "Import a file"), file), h("h4", {}, "Installed"));
if (!list.length) box.append(h("p", { class: "note" }, "No extensions yet."));
for (const x of list) {
const m = parseMeta(x.code);
box.append(h("div", { class: "row wrap" }, h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!x.on, onchange: e => { x.on = e.target.checked; saveSettings(); } }), x.name, h("small", {}, m.match.length ? "Runs on: " + m.match.join(", ") : "Runs on every site")), h("button", { class: "btn ghost", onclick: () => { settings.extensions = list.filter(y => y !== x); saveSettings(); again(); } }, "Remove")));
}
return box;
}
function capsText() {
const c = NET.caps;
if (!c) return "Server capabilities: not loaded yet (or the transport has no server).";
return "This server offers: edge relay" + (c.routes.socks5 ? ", SOCKS5 backend" : "") + (c.routes.tor ? ", Tor backend" : "") + (c.routes.upstream ? ", upstream Wisp fallback" : "") + (c.auth ? ". An access key is required." : ". No access key is required.") + (!c.routes.socks5 && !c.routes.tor ? " SOCKS5 and Tor are not configured on it." : "");
}
function keyEditor() {
const k = h("input", { type: "password", value: secret.get(), placeholder: "Only if the server requires one", autocomplete: "off", spellcheck: "false" });
const r = h("input", { type: "checkbox", checked: secret.remembered() });
const save = () => { secret.set(k.value.trim(), r.checked); applyNet(); toast("Access key saved"); };
return h("div", { class: "group" }, h("label", {}, "Access key", k, h("small", {}, "Kept in this tab's session storage unless you choose to remember it. It is never written to the page's source or the repository.")), h("label", { class: "check" }, r, "Remember on this device"), h("button", { class: "btn ghost", onclick: save }, "Save key"));
}
function endpointEditor(again) {
const box = h("div", { class: "group" }, h("h4", {}, "Routing endpoints"));
const sel = h("select", { onchange: e => { settings.endpoint = e.target.value; saveSettings(); applyNet(); } }, h("option", { value: "default" }, "Default: this Candify server"), (settings.endpoints || []).map((e, i) => h("option", { value: String(i), selected: String(settings.endpoint) === String(i) }, e.name)));
sel.value = String(settings.endpoint);
box.append(h("label", {}, "Preferred Wisp endpoint", sel, h("small", {}, "Other endpoints stay in the fallback list.")));
(settings.endpoints || []).forEach((e, i) => box.append(h("div", { class: "kv" }, h("span", {}, e.name), h("code", {}, e.url), h("button", { class: "btn ghost", onclick: () => { settings.endpoints.splice(i, 1); if (String(settings.endpoint) === String(i)) settings.endpoint = "default"; saveSettings(); applyNet(); again(); } }, "Remove"))));
const name = h("input", { placeholder: "Name, for example InvisiProxy", spellcheck: "false" });
const url = h("input", { placeholder: "wss://your-host.example/wisp/", spellcheck: "false" });
box.append(h("div", { class: "kv add" }, name, url, h("button", { class: "btn", onclick: () => { const u = cleanWisp(url.value); if (!u) return toast("Use a wss:// URL (ws:// only for localhost)"); settings.endpoints.push({ name: name.value.trim().slice(0, 40) || new URL(u).host, url: u }); saveSettings(); applyNet(); again(); } }, "Add")));
box.append(h("small", { class: "hint" }, "InvisiProxy is a Node.js server and cannot run inside a Worker. Deploy it yourself and add its /wisp/ URL here to route through it, including its own SOCKS5 and Tor setup."));
return box;
}
function disguiseEditor(again) {
const box = h("div", { class: "group" }, h("h4", {}, "Custom disguises"));
(settings.disguises || []).forEach((d, i) => box.append(h("div", { class: "kv" }, h("span", {}, d.name), h("code", {}, d.title), h("button", { class: "btn ghost", onclick: () => { settings.disguises.splice(i, 1); saveSettings(); again(); } }, "Remove"))));
const n = h("input", { placeholder: "Name", spellcheck: "false" }), t = h("input", { placeholder: "Tab title", spellcheck: "false" }), ic = h("input", { placeholder: "Icon URL (optional)", spellcheck: "false" });
box.append(h("div", { class: "kv add" }, n, t, ic, h("button", { class: "btn", onclick: () => { if (!t.value.trim()) return toast("Enter a tab title"); if (ic.value.trim() && !okHttp(ic.value.trim())) return toast("Icon must be an http or https URL"); settings.disguises.push({ name: n.value.trim().slice(0, 30) || t.value.trim().slice(0, 30), title: t.value.trim().replace(/\|/g, " ").slice(0, 80), icon: ic.value.trim() || "icon.svg" }); saveSettings(); again(); } }, "Add")));
return box;
}
function engineCards() {
const box = h("div", { class: "cards" });
for (const e of Object.values(ENGINES)) {
const v = e.id === "ultraviolet" ? CDY.versions.ultraviolet : e.id === "kandikane" ? "KandiKane " + CDY.versions.kandikane + " on Scramjet " + CDY.versions.scramjet : CDY.versions.scramjet;
box.append(h("div", { class: "card" + (engine && engine.id === e.id ? " on" : "") }, h("b", {}, e.name, engine && engine.id === e.id ? h("em", {}, " active") : null), h("span", {}, "Version: " + v), h("p", {}, e.note)));
}
box.append(h("div", { class: "card" }, h("b", {}, "Transports"), h("span", {}, "bare-mux " + CDY.versions.baremux + " · libcurl " + CDY.versions.libcurl + " · epoxy " + CDY.versions.epoxy), h("p", {}, "Wisp is the wire protocol used by both Wisp clients.")));
return box;
}
const KEYS = [["Alt+T", "New tab"], ["Alt+Shift+T", "Reopen closed tab"], ["Alt+W", "Close tab"], ["Alt+1 to 9", "Jump to tab"], ["Ctrl+Tab", "Next tab"], ["Ctrl+L or Alt+D", "Focus address bar"], ["Ctrl+R or F5", "Reload"], ["Alt+Left or Right", "Back or forward"], ["Alt+H", "History"], ["Alt+B", "Bookmarks"], ["Alt+Shift+D", "Diagnostics"], ["Alt+,", "Settings"], ["Alt+/", "This list"]];
const shortcutTable = () => h("table", { class: "keys" }, KEYS.map(k => h("tr", {}, h("td", {}, h("kbd", {}, k[0])), h("td", {}, k[1]))));
function aboutBox() {
const v = CDY.versions;
return h("div", { class: "about" }, h("p", {}, "Candify " + v.candify + ", build " + v.build + ". Powered by the KandiKane engine."), h("p", {}, "Candify is a spinoff of ", h("a", { href: SPEEDSTER, target: "_blank", rel: "noopener" }, "Speedster"), ", the original browser-in-a-browser proxy it grew from."), h("p", { class: "note" }, "Open source under AGPL-3.0. Includes Scramjet (MIT), Ultraviolet (Apache-2.0), bare-mux, libcurl-transport and epoxy-transport (AGPL-3.0). See NOTICE.md in the repository."), h("p", { class: "note" }, "Privacy: with the edge route, requests pass through your Cloudflare Worker in readable form, so the Worker's operator can see them. With Wisp, TLS runs in your browser and the operator only sees encrypted bytes plus the destination host and port."));
}
function openSettings(id) {
if (id) current = id;
const nav = $("#set-nav"), pane = $("#set-pane");
nav.innerHTML = "";
for (const s of SECTIONS) nav.append(h("button", { class: s.id === current ? "on" : "", onclick: () => { current = s.id; openSettings(); } }, s.name));
render(pane, current);
$("#settings").classList.add("show");
$("#modal-bg").classList.add("show");
}
function closeSettings() { $("#settings").classList.remove("show"); $("#modal-bg").classList.remove("show"); }
$("#modal-bg").onclick = closeSettings;
$("[data-close]").onclick = closeSettings;
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#settings").classList.contains("show")) closeSettings(); });
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const fmt = n => n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? (n / 1024).toFixed(1) + " KB" : Math.round(n) + " B";
let testOut = [];
let diagBuilt = false;
const testLine = (ok, label, detail) => { testOut.push({ ok, label, detail }); paintTests(); };
function paintTests() { const b = $("#dg-tests"); if (!b) return; b.innerHTML = ""; for (const t of testOut) b.append(h("div", { class: "tl " + (t.ok === true ? "ok" : t.ok === false ? "bad" : "") }, h("b", {}, t.label), h("span", {}, t.detail))); }
async function runNetTests() {
testOut = [];
const srv = serverBase();
try { const t = []; for (let i = 0; i < 5; i++) { const s = performance.now(); const r = await fetch(srv + "diag/ping", { cache: "no-store" }); const j = await r.json(); t.push(performance.now() - s); if (i === 0) var colo = j.colo; } testLine(true, "Edge latency", "median " + Math.round(median(t)) + " ms, min " + Math.round(Math.min(...t)) + " ms, max " + Math.round(Math.max(...t)) + " ms over 5 requests" + (colo ? " (Cloudflare " + colo + ")" : "")); } catch (e) { testLine(false, "Edge latency", "failed: " + (e && e.message || e)); }
await new Promise(res => {
const url = defaultWisp();
const s = performance.now();
let ws, fin = false;
const end = (ok, d) => { if (fin) return; fin = true; try { ws.close(); } catch { } testLine(ok, "Wisp handshake", d); res(); };
try { ws = new WebSocket(url); ws.binaryType = "arraybuffer"; ws.onmessage = e => { const v = new DataView(e.data); end(v.getUint8(0) === 3, v.getUint8(0) === 3 ? Math.round(performance.now() - s) + " ms to first CONTINUE, buffer " + v.getUint32(5, true) : "not a Wisp server"); }; ws.onerror = () => end(false, "could not connect to " + url.replace(/k-[^/]+\//, "k-…/")); ws.onclose = () => end(false, "connection closed"); setTimeout(() => end(false, "timed out"), 8000); } catch { end(false, "invalid URL"); }
});
try { const s = performance.now(); const r = await fetch(srv + "diag/bytes?n=4194304", { cache: "no-store" }); const rd = r.body.getReader(); let n = 0, first = 0; for (;;) { const { value, done } = await rd.read(); if (done) break; if (!first) first = performance.now() - s; n += value.length; } const dt = (performance.now() - s) / 1000; testLine(true, "Edge download", fmt(n) + " in " + dt.toFixed(2) + " s = " + ((n * 8) / dt / 1e6).toFixed(1) + " Mbit/s, first byte " + Math.round(first) + " ms"); } catch (e) { testLine(false, "Edge download", "failed: " + (e && e.message || e)); }
await new Promise(res => {
let ws, fin = false;
const t = [];
let sent = 0, s0 = 0;
const end = (ok, d) => { if (fin) return; fin = true; try { ws.close(); } catch { } testLine(ok, "WebSocket echo", d); res(); };
try { ws = new WebSocket(wsOf(srv) + "diag/ws"); ws.onopen = () => { s0 = performance.now(); ws.send("0"); }; ws.onmessage = () => { t.push(performance.now() - s0); if (++sent >= 20) return end(true, "median " + Math.round(median(t)) + " ms over 20 round trips"); s0 = performance.now(); ws.send(String(sent)); }; ws.onerror = () => end(false, "could not connect"); ws.onclose = () => end(false, "closed early"); setTimeout(() => end(false, "timed out"), 8000); } catch { end(false, "invalid URL"); }
});
testLine(null, "Done", new Date().toLocaleTimeString());
}
function pageLoad(url, probe) {
return new Promise(res => {
if (!engine) return res({ ms: null, err: "engine not ready" });
const f = document.createElement("iframe");
f.style.cssText = "position:fixed;left:-9999px;top:0;width:1280px;height:800px;border:0";
document.body.append(f);
const fr = engine.createFrame(f);
const s = performance.now();
let fin = false;
const end = r => { if (fin) return; fin = true; clearTimeout(to); try { f.remove(); } catch { } res(r); };
const to = setTimeout(() => end({ ms: null, err: "timed out after 30 s" }), 30000);
f.addEventListener("load", () => { let ok = false; try { ok = engine.owns(f.contentWindow.location.href); } catch { } if (!ok) return; const ms = performance.now() - s; if (!probe) return end({ ms }); setTimeout(() => { let d = {}; try { const doc = f.contentDocument; d = { title: doc.title || "", len: ((doc.body && doc.body.innerText) || "").length, els: doc.getElementsByTagName("*").length }; } catch (e) { d = { err: String((e && e.message) || e) }; } end({ ms, ...d }); }, 6000); });
fr.go(url);
});
}
async function runLoadTest() {
const url = safeUrl($("#dg-url").value.trim());
if (!url) return toast("Enter an http or https address");
const n = +$("#dg-runs").value;
$("#dg-load").disabled = true;
const times = [];
for (let i = 0; i < n; i++) {
testLine(null, "Page load", "run " + (i + 1) + " of " + n + " on " + new URL(url).host + "...");
const r = await pageLoad(url);
testOut.pop();
if (r.ms == null) { testLine(false, "Page load " + (i + 1), r.err); break; }
times.push(r.ms);
testLine(true, "Page load " + (i + 1) + (i === 0 ? " (cold)" : " (warm)"), Math.round(r.ms) + " ms");
}
$("#dg-load").disabled = false;
if (times.length) {
const b = store.get("bench", []);
b.unshift({ engine: engine.name, transport: settings.transport, route: settings.route, url: new URL(url).host, cold: Math.round(times[0]), warm: times.length > 1 ? Math.round(median(times.slice(1))) : null, runs: times.length, t: Date.now(), conn: (navigator.connection && navigator.connection.effectiveType) || "" });
if (b.length > 40) b.length = 40;
store.set("bench", b);
diagBuilt = false;
renderDiag();
}
}

const autoLabel = { ok: "Loaded with content", sparse: "Loaded, little content", fail: "Failed" };
function autoVerdict(r) { if (r.ms == null || r.err) return "fail"; return r.title && (r.len >= 200 || r.els >= 300) ? "ok" : "sparse"; }
async function autoRun(q) {
const id = q.ids[q.k];
const all = store.get("auto", {});
for (const [n, u] of SITES) {
testLine(null, "Auto-test " + ENGINES[id].name, n + "...");
const r = await pageLoad(u, true);
testOut.pop();
const v = autoVerdict(r);
(all[n] = all[n] || {})[id] = { v, ms: r.ms == null ? null : Math.round(r.ms), title: (r.title || "").slice(0, 60), len: r.len || 0, els: r.els || 0, err: r.err || "", t: Date.now() };
store.set("auto", all);
testLine(v === "ok", ENGINES[id].name + " / " + n, autoLabel[v] + (r.ms != null ? ", load event " + Math.round(r.ms) + " ms, " + (r.len || 0) + " characters of text, " + (r.els || 0) + " elements" : ": " + r.err));
}
q.k++;
if (q.k < q.ids.length) { store.set("autoq", q); toast("Switching engine..."); setTimeout(() => { settings.engine = q.ids[q.k]; saveSettings(); location.reload(); }, 800); return; }
store.remove ? store.remove("autoq") : store.set("autoq", null);
settings.engine = q.orig;
saveSettings();
toast("Auto-test finished. Restoring engine...");
setTimeout(() => location.reload(), 1200);
}
function startAuto() {
store.set("auto", {});
store.set("autoq", { ids: Object.keys(ENGINES), k: 0, orig: settings.engine, tries: 0 });
settings.engine = Object.keys(ENGINES)[0];
saveSettings();
location.reload();
}
async function autoResume() {
const q = store.get("autoq", null);
if (!q) return;
q.tries = (q.tries || 0) + 1;
if (q.tries > 3 * q.ids.length) { store.set("autoq", null); return; }
store.set("autoq", q);
if (!engine || engine.id !== q.ids[q.k]) { settings.engine = q.ids[q.k]; saveSettings(); if (q.tries > 1 && !engine) { q.k++; if (q.k >= q.ids.length) { store.set("autoq", null); settings.engine = q.orig; saveSettings(); } else store.set("autoq", q); } setTimeout(() => location.reload(), 400); return; }
openInternal(DIAG);
testOut = [];
await new Promise(r => setTimeout(r, 800));
await autoRun(q);
}
const SITES = [["YouTube", "https://www.youtube.com/"], ["Google", "https://www.google.com/"], ["Reddit", "https://www.reddit.com/"], ["Discord", "https://discord.com/app"], ["GitHub", "https://github.com/"], ["Gmail", "https://mail.google.com/"], ["Create Gmail", "https://accounts.google.com/signup/v2/createaccount?service=mail&flowName=GlifWebSignIn&flowEntry=SignUp"]];
function statRow(label, id, value) { return h("div", { class: "stat" }, h("span", {}, label), h("b", { id }, value)); }
function liveValues() {
const o = {};
o["st-req"] = String(NET.reqs);
o["st-fail"] = String(NET.fails);
o["st-blk"] = String(NET.blocked);
o["st-ttfb"] = NET.reqs ? Math.round(NET.ttfbSum / NET.reqs) + " ms" : "none yet";
o["st-bw"] = fmt(throughput()) + "/s";
o["st-data"] = fmt(NET.bytes);
o["st-rtt"] = NET.rtt ? NET.rtt + " ms (" + NET.q + ")" : "not measured";
o["st-chain"] = NET.chain.length ? NET.chain.join(" → ") : "none";
o["st-heap"] = performance.memory ? fmt(performance.memory.usedJSHeapSize) + " of " + fmt(performance.memory.jsHeapSizeLimit) : "not exposed by this browser";
o["st-long"] = Math.round(NET.long) + " ms";
const s = NET.sw;
o["st-cache"] = s ? s.hit + " hits, " + s.miss + " misses, " + s.dedupe + " merged, " + s.stored + " stored, " + s.queued + " queued" : engine && engine.id === "kandikane" ? "no data yet" : "KandiKane only";
return o;
}
function renderDiag(live) {
const page = $("#diag-page .dg-inner");
if (live && diagBuilt) {
for (const [k, v] of Object.entries(liveValues())) { const e = document.getElementById(k); if (e && e.textContent !== v) e.textContent = v; }
const rb = $("#dg-routes");
if (rb) { rb.innerHTML = ""; for (const [r, s] of Object.entries(NET.routes)) rb.append(h("tr", {}, h("td", {}, r), h("td", {}, String(s.n)), h("td", {}, String(s.err)), h("td", {}, s.n ? Math.round(s.ttfb / s.n) + " ms" : "-"), h("td", {}, fmt(s.bytes)))); if (!Object.keys(NET.routes).length) rb.append(h("tr", {}, h("td", { colspan: 5 }, "No requests yet"))); }
const eb = $("#dg-errs");
if (eb) { eb.innerHTML = ""; const all = [...CDY.errors.map(e => ({ t: e.t, who: e.src, msg: e.msg })), ...NET.errors.map(e => ({ t: e.t, who: e.route + (e.host ? " " + e.host : ""), msg: e.msg }))].sort((a, b) => b.t - a.t).slice(0, 12); for (const e of all) eb.append(h("div", { class: "tl bad" }, h("b", {}, new Date(e.t).toLocaleTimeString() + " " + e.who), h("span", {}, e.msg))); if (!all.length) eb.append(h("div", { class: "tl" }, h("span", {}, "No errors recorded."))); }
return;
}
diagBuilt = true;
page.innerHTML = "";
page.append(h("h2", {}, "Diagnostics"), h("p", { class: "note" }, "Every number here is measured in this browser from real traffic or from the tests you run. Nothing is pre-filled."));
const lv = liveValues();
page.append(h("div", { class: "dg-head" }, h("span", {}, "Engine: " + (engine ? engine.name + " " + engine.version : "not started")), h("span", {}, "Transport: " + settings.transport), h("span", {}, "Routing: " + settings.route)));
page.append(h("div", { class: "stats" }, statRow("Requests", "st-req", lv["st-req"]), statRow("Failures", "st-fail", lv["st-fail"]), statRow("Blocked by privacy filter", "st-blk", lv["st-blk"]), statRow("Average time to first byte", "st-ttfb", lv["st-ttfb"]), statRow("Throughput (last 10 s)", "st-bw", lv["st-bw"]), statRow("Data transferred", "st-data", lv["st-data"]), statRow("Edge latency", "st-rtt", lv["st-rtt"]), statRow("Route order", "st-chain", lv["st-chain"]), statRow("Page JS heap", "st-heap", lv["st-heap"]), statRow("Main thread long tasks", "st-long", lv["st-long"]), statRow("Asset cache", "st-cache", lv["st-cache"])));
page.append(h("p", { class: "note" }, "CPU: browsers do not expose CPU usage to pages, so long-task time (work that blocked the main thread for over 50 ms) is shown instead. Memory uses Chrome's JS heap counter when present."));
page.append(h("h3", {}, "Routes"), h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, ["Route", "Requests", "Failures", "Avg first byte", "Data"].map(x => h("th", {}, x)))), h("tbody", { id: "dg-routes" })));
page.append(h("h3", {}, "Server"), h("p", { class: "note", id: "dg-caps" }, capsText()));
page.append(h("h3", {}, "Recent errors"), h("div", { id: "dg-errs", class: "tests" }));
page.append(h("h3", {}, "Tests"), h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: runNetTests }, "Run network tests"), h("input", { id: "dg-url", value: "https://example.com/", spellcheck: "false" }), h("select", { id: "dg-runs" }, [["1", "1 run"], ["3", "3 runs"], ["5", "5 runs"]].map(o => h("option", { value: o[0] }, o[1]))), h("button", { class: "btn", id: "dg-load", onclick: runLoadTest }, "Page load test")), h("p", { class: "note" }, "A page load test loads the address through the active engine, transport and route in a hidden frame. The first run is cold. Later runs are warm and show caching effects."), h("div", { id: "dg-tests", class: "tests" }));
const bench = store.get("bench", []);
page.append(h("h3", {}, "Page load results on this device"), h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, ["When", "Engine", "Transport", "Route", "Site", "Cold", "Warm (median)", "Runs"].map(x => h("th", {}, x)))), h("tbody", {}, bench.map(b => h("tr", {}, h("td", {}, new Date(b.t).toLocaleString()), h("td", {}, b.engine), h("td", {}, b.transport), h("td", {}, b.route), h("td", {}, b.url), h("td", {}, b.cold + " ms"), h("td", {}, b.warm == null ? "-" : b.warm + " ms"), h("td", {}, String(b.runs)))), !bench.length && h("tr", {}, h("td", { colspan: 8 }, "No runs yet. To compare engines, switch engine, then run the same test again under the same network conditions.")))), bench.length ? h("button", { class: "btn ghost", onclick: () => { store.set("bench", []); diagBuilt = false; renderDiag(); } }, "Clear results") : null);
const comp = store.get("compat", {});
const cmp = h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, h("th", {}, "Site"), Object.values(ENGINES).map(e => h("th", {}, e.name)))), h("tbody", {}, SITES.map(([n, u]) => h("tr", {}, h("td", {}, h("button", { class: "btn ghost", onclick: () => makeTab(u) }, "Open " + n)), Object.keys(ENGINES).map(id => h("td", {}, h("select", { onchange: e => { const c = store.get("compat", {}); (c[n] = c[n] || {})[id] = e.target.value; store.set("compat", c); } }, [["", "Not tested"], ["works", "Works"], ["partial", "Partly works"], ["broken", "Broken"]].map(o => h("option", { value: o[0], selected: ((comp[n] || {})[id] || "") === o[0] }, o[1])))))))));
page.append(h("h3", {}, "Compatibility log"), h("p", { class: "note" }, "You record what you see. Candify makes no compatibility claims it has not tested, and nothing is filled in for you."), cmp);
const au = store.get("auto", {});
page.append(h("h3", {}, "Automatic site test"), h("p", { class: "note" }, "Loads each site through each engine in a hidden frame, waits 6 s, then records whether the page loaded and rendered text. This does not prove logins, video or other interaction work."), h("button", { class: "btn", onclick: startAuto }, "Auto-test all engines"), h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, h("th", {}, "Site"), Object.values(ENGINES).map(e => h("th", {}, e.name)))), h("tbody", {}, SITES.map(([n]) => h("tr", {}, h("td", {}, n), Object.keys(ENGINES).map(id => { const r = (au[n] || {})[id]; return h("td", { title: r ? r.title : "" }, r ? autoLabel[r.v] + (r.ms != null ? " (" + r.ms + " ms)" : "") : "Not run"); }))))));
paintTests();
renderDiag(true);
}
boot();
