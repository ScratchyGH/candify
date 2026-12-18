const NEWTAB = "candify://newtab";
const HISTORY = "candify://history";
const BOOKMARKS = "candify://bookmarks";
const DIAG = "candify://diagnostics";
const SPEEDSTER = "https://github.com/ScratchyGH/speedster";
const BLANK_ICON = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const DEFAULT_TILES = [
{ title: "Google", url: "https://www.google.com/" },
{ title: "YouTube", url: "https://www.youtube.com/" },
{ title: "Wikipedia", url: "https://www.wikipedia.org/" },
{ title: "GitHub", url: "https://github.com/" },
{ title: "Reddit", url: "https://www.reddit.com/" },
{ title: "Spotify", url: "https://open.spotify.com/" },
{ title: "Twitch", url: "https://www.twitch.tv/" },
{ title: "Discord", url: "https://discord.com/app" },
{ title: "Gmail", url: "https://mail.google.com/" },
{ title: "Create Gmail", url: "https://accounts.google.com/signup/v2/createaccount?service=mail&flowName=GlifWebSignIn&flowEntry=SignUp" }
];
let tiles = store.get("tiles", DEFAULT_TILES);
let bookmarks = store.get("bookmarks", []);
let hist = store.get("history", []);
let closed = [];
let tabs = [];
let active = null;
let ready = false;
let seq = 0;
let engine = null;
let blurred = false;
const isInternal = u => u.startsWith("candify://");
const conn = new BareMux.BareMuxConnection(base + "baremux/worker.js");
const proxied = u => engine ? engine.encode(u) : "icon.svg";
const favFor = u => { try { const h = new URL(u).hostname; return ready ? proxied("https://www.google.com/s2/favicons?sz=64&domain=" + h) : "icon.svg"; } catch { return "icon.svg"; } };
const toast = (() => { let el, t; return msg => { if (!el) { el = document.createElement("div"); el.id = "toast"; document.body.append(el); } el.textContent = msg; el.classList.add("show"); clearTimeout(t); t = setTimeout(() => el.classList.remove("show"), 2600); }; })();
function safeUrl(s) {
try { const u = new URL(s); if (!/^https?:$/.test(u.protocol) || s.length > 8192) return null; return u.href; } catch { return null; }
}
function resolve(input) {
const s = input.trim();
if (!s) return null;
if (isInternal(s)) return s;
if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return safeUrl(s);
if (/^(localhost|\[[0-9a-f:]+\]|(\d{1,3}\.){3}\d{1,3})(:\d+)?(\/.*)?$/i.test(s)) return "http://" + s;
if (!/\s/.test(s) && /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(s)) return "https://" + s;
return settings.searchEngine.replace("%s", encodeURIComponent(s));
}
function display(u) {
if (u === NEWTAB) return "";
return u.replace(/^https?:\/\/(www\.)?/, m => m.startsWith("https") ? "" : m).replace(/\/$/, "");
}
function makeTab(url = NEWTAB, activate = true) {
const id = ++seq;
const el = document.createElement("div");
el.className = "tab";
el.draggable = true;
el.innerHTML = '<img class="fav" src="icon.svg" alt=""><i class="spin"></i><span class="title">New Tab</span><button class="x" title="Close tab"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
const iframe = document.createElement("iframe");
iframe.setAttribute("allow", "fullscreen; autoplay; clipboard-read; clipboard-write; encrypted-media; picture-in-picture; gamepad; camera; microphone; geolocation");
iframe.setAttribute("allowfullscreen", "");
$("#views").append(iframe);
const tab = { id, el, iframe, frame: null, seen: Date.now(), url: NEWTAB, title: "New Tab", icon: "icon.svg", loading: false };
el.querySelector(".fav").onerror = e => { e.target.src = "icon.svg"; };
el.addEventListener("mousedown", e => { if (e.button === 1) { e.preventDefault(); closeTab(tab); } });
el.addEventListener("click", e => { if (e.target.closest(".x")) { e.stopPropagation(); closeTab(tab); } else select(tab); });
el.addEventListener("dragstart", e => { el.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; });
el.addEventListener("dragend", () => { el.classList.remove("dragging"); tabs.sort((a, b) => [...$("#tabs").children].indexOf(a.el) - [...$("#tabs").children].indexOf(b.el)); persist(); });
el.addEventListener("dragover", e => { e.preventDefault(); const d = $(".tab.dragging"); if (!d || d === el) return; const r = el.getBoundingClientRect(); $("#tabs").insertBefore(d, e.clientX < r.left + r.width / 2 ? el : el.nextSibling); });
if (ready) attach(tab);
iframe.addEventListener("load", () => onLoad(tab));
tabs.splice(active ? tabs.indexOf(active) + 1 : tabs.length, 0, tab);
if (active && active.el.nextSibling) $("#tabs").insertBefore(el, active.el.nextSibling); else $("#tabs").append(el);
layoutTabs();
if (activate) select(tab);
navigate(tab, url);
return tab;
}
function closeTab(tab) {
const i = tabs.indexOf(tab);
if (i < 0) return;
if (!isInternal(tab.url)) closed.push(tab.url);
if (closed.length > 25) closed.shift();
tabs.splice(i, 1);
tab.el.remove();
tab.iframe.remove();
if (!tabs.length) { active = null; makeTab(); return; }
if (active === tab) select(tabs[Math.min(i, tabs.length - 1)]);
layoutTabs();
persist();
}
function select(tab) {
if (active && active !== tab) active.seen = Date.now();
tab.seen = Date.now();
active = tab;
if (tab.frozen) { tab.frozen = false; setTimeout(() => navigate(tab, tab.url), 0); }
for (const t of tabs) { t.el.classList.toggle("active", t === tab); t.iframe.classList.toggle("active", t === tab && !isInternal(t.url)); }
tab.el.scrollIntoView({ block: "nearest", inline: "nearest" });
syncChrome();
}
function navigate(tab, input) {
const url = resolve(input);
if (!url) { if (input && input.trim()) toast("Unsupported address"); return; }
if (isInternal(url)) {
tab.url = url;
tab.title = ({ [HISTORY]: "History", [BOOKMARKS]: "Bookmarks", [DIAG]: "Diagnostics" })[url] || "New Tab";
tab.icon = "icon.svg";
setLoading(tab, false);
renderTab(tab);
if (tab === active) select(tab);
persist();
return;
}
if (!ready) { tab.pending = url; tab.url = url; tab.title = display(url); renderTab(tab); syncChrome(); return; }
tab.url = url;
tab.title = display(url);
setLoading(tab, true);
tab.frame.go(url);
renderTab(tab);
if (tab === active) select(tab);
persist();
}
function onUrl(tab, url) {
if (!url || url === "about:blank") return;
tab.url = url;
renderTab(tab);
if (tab === active) syncChrome();
persist();
}
function onLoad(tab) {
if (isInternal(tab.url)) return setLoading(tab, false);
let win, href;
try { win = tab.iframe.contentWindow; href = win.location.href; } catch { return setLoading(tab, false); }
if (!engine || !engine.owns(href)) return;
setLoading(tab, false);
try { const real = engine.decode(href); if (/^https?:/.test(real)) tab.url = real; } catch { }
readMeta(tab);
addHistory(tab);
hookKeys(win);
if (tab === active) syncChrome();
persist();
}
function readMeta(tab) {
let doc;
try { doc = tab.iframe.contentDocument; } catch { return; }
if (!doc) return;
const title = (doc.title || "").trim();
tab.title = title || display(tab.url);
let icon = null;
try {
const link = doc.querySelector('link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]');
if (link) { const raw = link.getAttribute("href"); const href = link.href; if (href && engine && engine.owns(href)) icon = href; else if (raw) icon = proxied(new URL(raw, tab.url).href); }
} catch { }
if (!icon) { try { icon = proxied(new URL("/favicon.ico", tab.url).href); } catch { icon = "icon.svg"; } }
tab.icon = icon;
renderTab(tab);
}
function setLoading(tab, on) {
tab.loading = on;
tab.el.classList.toggle("loading", on);
if (tab === active) progress(on);
if (tab === active) $("#reload").classList.toggle("loading", on);
}
let progTimer;
function progress(on) {
const bar = $("#progress"), i = bar.querySelector("i");
clearInterval(progTimer);
if (on) {
bar.classList.add("on");
let w = 8;
i.style.width = w + "%";
progTimer = setInterval(() => { w += (90 - w) * 0.08; i.style.width = w + "%"; }, 200);
} else {
i.style.width = "100%";
setTimeout(() => { bar.classList.remove("on"); setTimeout(() => { if (!active || !active.loading) i.style.width = "0"; }, 300); }, 200);
}
}
function renderTab(tab) {
tab.el.querySelector(".title").textContent = tab.title || "New Tab";
tab.el.title = tab.title + (isInternal(tab.url) ? "" : "\n" + tab.url);
const img = tab.el.querySelector(".fav");
if (img.getAttribute("src") !== tab.icon) img.src = tab.icon;
}
function layoutTabs() {
requestAnimationFrame(() => { for (const t of tabs) t.el.classList.toggle("narrow", t.el.offsetWidth < 90); });
}
function syncChrome() {
const tab = active;
if (!tab) return;
const addr = $("#address");
if (document.activeElement !== addr) addr.value = display(tab.url);
const omni = $("#omnibox");
omni.classList.toggle("internal", isInternal(tab.url) || !tab.url);
omni.classList.toggle("insecure", tab.url.startsWith("http:"));
$("#site-info").title = siteInfo(tab);
$("#newtab").classList.toggle("show", tab.url === NEWTAB);
$("#history-page").classList.toggle("show", tab.url === HISTORY);
$("#bookmarks-page").classList.toggle("show", tab.url === BOOKMARKS);
$("#diag-page").classList.toggle("show", tab.url === DIAG);
if (tab.url === NEWTAB) renderTiles();
if (tab.url === HISTORY) renderHistory();
if (tab.url === BOOKMARKS) renderBookmarkManager();
if (tab.url === DIAG) renderDiag();
$("#star").classList.toggle("on", bookmarks.some(b => b.url === tab.url));
$("#reload").classList.toggle("loading", tab.loading);
$("#progress").classList.toggle("on", tab.loading);
const cl = cloakInfo();
document.title = cl ? cl.title : settings.pageTitle && tab.url !== NEWTAB && !isInternal(tab.url) ? (tab.title || "Candify") + " - Candify" : "Candify";
}
function persist() {
store.set("tabs", { list: tabs.map(t => t.pending || t.url), active: tabs.indexOf(active) });
}
function addHistory(tab) {
if (isInternal(tab.url)) return;
const last = hist[0];
if (last && last.url === tab.url) { last.title = tab.title; last.time = Date.now(); }
else hist.unshift({ url: tab.url, title: tab.title, time: Date.now() });
if (hist.length > 1500) hist.length = 1500;
store.set("history", hist);
}
function renderTiles() {
const box = $("#tiles");
box.innerHTML = "";
tiles.forEach((t, i) => {
const el = document.createElement("div");
el.className = "tile";
el.innerHTML = '<div class="ic"><img alt=""></div><span></span><button class="rm" title="Remove"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
el.querySelector("img").src = favFor(t.url);
el.querySelector("img").onerror = e => { e.target.src = "icon.svg"; };
el.querySelector("span").textContent = t.title;
el.onclick = e => { if (e.target.closest(".rm")) { tiles.splice(i, 1); store.set("tiles", tiles); renderTiles(); } else navigate(active, t.url); };
box.append(el);
});
const add = document.createElement("div");
add.className = "tile add";
add.innerHTML = '<div class="ic"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></div><span>Add shortcut</span>';
add.onclick = () => { const u = prompt("Shortcut URL"); if (!u) return; const url = resolve(u); let title; try { title = prompt("Name", new URL(url).hostname.replace(/^www\./, "")) || url; } catch { title = u; } tiles.push({ title, url }); store.set("tiles", tiles); renderTiles(); };
box.append(add);
}
function renderBookmarks() {
const bar = $("#bookmarks");
bar.classList.toggle("hide", !settings.bar);
bar.innerHTML = "";
for (const b of bookmarks) {
const el = document.createElement("button");
el.className = "bm";
el.title = b.title + "\n" + b.url;
el.innerHTML = '<img alt=""><span></span>';
el.querySelector("img").src = favFor(b.url);
el.querySelector("img").onerror = e => { e.target.src = "icon.svg"; };
el.querySelector("span").textContent = b.title;
el.onclick = e => { if (e.ctrlKey || e.metaKey) makeTab(b.url, false); else navigate(active, b.url); };
el.onauxclick = e => { if (e.button === 1) makeTab(b.url, false); };
el.oncontextmenu = e => { e.preventDefault(); if (confirm("Remove bookmark \"" + b.title + "\"?")) { bookmarks = bookmarks.filter(x => x !== b); store.set("bookmarks", bookmarks); renderBookmarks(); syncChrome(); } };
bar.append(el);
}
}
function renderHistory() {
const q = $("#hp-filter").value.trim().toLowerCase();
const list = $("#hp-list");
list.innerHTML = "";
let day = "";
for (const h of hist.filter(h => !q || h.url.toLowerCase().includes(q) || (h.title || "").toLowerCase().includes(q)).slice(0, 400)) {
const d = new Date(h.time);
const label = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
if (label !== day) { day = label; const el = document.createElement("div"); el.className = "hp-day"; el.textContent = label; list.append(el); }
const row = document.createElement("div");
row.className = "hp-row";
row.innerHTML = '<time></time><img alt=""><span class="t"></span><span class="u"></span>';
row.querySelector("time").textContent = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
row.querySelector("img").src = favFor(h.url);
row.querySelector("img").onerror = e => { e.target.src = "icon.svg"; };
row.querySelector(".t").textContent = h.title || h.url;
row.querySelector(".u").textContent = h.url;
row.onclick = () => navigate(active, h.url);
list.append(row);
}
if (!list.children.length) list.innerHTML = '<p style="color:var(--dim);padding:20px 10px">No history yet</p>';
}
const addr = $("#address");
let sel = -1, items = [];
function suggest() {
const q = addr.value.trim().toLowerCase();
const box = $("#suggest");
if (!q) { box.classList.remove("show"); items = []; return; }
const seen = new Set();
items = [{ kind: "go", text: addr.value.trim(), url: resolve(addr.value) }];
for (const h of [...bookmarks, ...hist]) {
if (items.length >= 7) break;
if (seen.has(h.url) || h.url === items[0].url) continue;
if (h.url.toLowerCase().includes(q) || (h.title || "").toLowerCase().includes(q)) { seen.add(h.url); items.push({ kind: "page", text: h.title || h.url, url: h.url }); }
}
sel = 0;
box.innerHTML = "";
items.forEach((it, i) => {
const el = document.createElement("div");
el.className = "sg" + (i === sel ? " sel" : "");
const searching = it.kind === "go" && it.url && it.url.startsWith(settings.searchEngine.split("%s")[0]);
el.innerHTML = (searching ? '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>' : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>') + '<span class="t"></span><span class="u"></span>';
el.querySelector(".t").textContent = it.text;
el.querySelector(".u").textContent = searching ? "— Search" : it.kind === "go" ? "" : "— " + display(it.url);
el.onmousedown = e => { e.preventDefault(); go(it.url); };
box.append(el);
});
box.classList.add("show");
}
function moveSel(d) {
if (!items.length) return;
sel = (sel + d + items.length) % items.length;
[...$("#suggest").children].forEach((c, i) => c.classList.toggle("sel", i === sel));
addr.value = items[sel].kind === "go" ? items[sel].text : items[sel].url;
}
function go(url) {
$("#suggest").classList.remove("show");
addr.blur();
if (url) navigate(active, url);
}
addr.addEventListener("input", suggest);
addr.addEventListener("focus", () => { $("#omnibox").classList.add("focus"); setTimeout(() => addr.select(), 0); });
addr.addEventListener("blur", () => { $("#omnibox").classList.remove("focus"); $("#suggest").classList.remove("show"); syncChrome(); });
addr.addEventListener("keydown", e => {
if (e.key === "ArrowDown") { e.preventDefault(); moveSel(1); }
else if (e.key === "ArrowUp") { e.preventDefault(); moveSel(-1); }
else if (e.key === "Escape") { addr.value = display(active.url); addr.blur(); }
});
$("#omnibox").addEventListener("submit", e => { e.preventDefault(); const it = items[sel]; go(it && $("#suggest").classList.contains("show") && it.kind === "page" ? it.url : resolve(addr.value)); });
$("#nt-form").addEventListener("submit", e => { e.preventDefault(); const v = $("#nt-input").value; $("#nt-input").value = ""; navigate(active, v); });
$("#back").onclick = () => { if (active && !isInternal(active.url)) active.frame.back(); };
$("#forward").onclick = () => { if (active && !isInternal(active.url)) active.frame.forward(); };
$("#reload").onclick = () => { if (!active || isInternal(active.url)) return; if (active.loading) { try { active.iframe.contentWindow.stop(); } catch { } setLoading(active, false); } else reload(active); };
$("#home").onclick = () => navigate(active, NEWTAB);
$("#newtab-btn").onclick = () => { makeTab(); $("#nt-input").focus(); };
$("#star").onclick = () => {
if (!active || isInternal(active.url)) return;
const i = bookmarks.findIndex(b => b.url === active.url);
if (i >= 0) { bookmarks.splice(i, 1); toast("Bookmark removed"); }
else { bookmarks.push({ title: active.title || display(active.url), url: active.url }); toast("Bookmarked"); }
store.set("bookmarks", bookmarks);
renderBookmarks();
syncChrome();
};
$("#hp-filter").addEventListener("input", renderHistory);
$("#hp-clear").onclick = () => { if (!confirm("Clear all browsing history?")) return; hist = []; store.set("history", hist); renderHistory(); };
function reload(tab) {
setLoading(tab, true);
try { tab.frame.reload(); } catch { tab.frame.go(tab.url); }
}
$("#menu-btn").onclick = e => { e.stopPropagation(); $("#menu").classList.toggle("show"); };
document.addEventListener("click", e => { if (!e.target.closest("#menu")) $("#menu").classList.remove("show"); });
$("#menu").onclick = e => {
const b = e.target.closest("button");
if (!b) return;
$("#menu").classList.remove("show");
action(b.dataset.act);
};
function panic() { const u = settings.panicUrl || "https://classroom.google.com/"; try { window.top.location.replace(u); } catch { location.replace(u); } }
function onKey(e) {
if (settings.panic && e.key === settings.panic && !e.ctrlKey && !e.altKey && !e.metaKey && !(e.target && (/^(input|textarea|select)$/i.test(e.target.tagName) || e.target.isContentEditable))) { e.preventDefault(); panic(); return; }
const k = e.key.toLowerCase();
if (e.altKey && !e.ctrlKey) {
if (k === "t" && e.shiftKey) { e.preventDefault(); action("reopen"); }
else if (k === "t") { e.preventDefault(); action("newtab"); }
else if (k === "w") { e.preventDefault(); closeTab(active); }
else if (k === "arrowleft") { e.preventDefault(); $("#back").click(); }
else if (k === "arrowright") { e.preventDefault(); $("#forward").click(); }
else if (k === "d" && e.shiftKey) { e.preventDefault(); action("diag"); }
else if (k === "b") { e.preventDefault(); action("bookmarks"); }
else if (k === "/") { e.preventDefault(); openSettings("shortcuts"); }
else if (k === "d") { e.preventDefault(); addr.focus(); }
else if (k === "h") { e.preventDefault(); action("history"); }
else if (k === ",") { e.preventDefault(); openSettings(); }
else if (/^[1-9]$/.test(k)) { e.preventDefault(); const t = k === "9" ? tabs[tabs.length - 1] : tabs[+k - 1]; if (t) select(t); }
}
if ((e.ctrlKey || e.metaKey) && !e.altKey) {
if (k === "l") { e.preventDefault(); addr.focus(); }
else if (k === "r") { e.preventDefault(); if (active && !isInternal(active.url)) reload(active); }
else if (k === "tab") { e.preventDefault(); const i = tabs.indexOf(active); select(tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length]); }
}
if (k === "f5") { e.preventDefault(); if (active && !isInternal(active.url)) reload(active); }
}
function hookKeys(win) {
try { if (win.__cdyKeys) return; win.__cdyKeys = 1; win.addEventListener("keydown", onKey, true); } catch { }
}
document.addEventListener("keydown", onKey, true);
window.addEventListener("resize", layoutTabs);
setInterval(() => { for (const t of tabs) if (!isInternal(t.url) && !t.loading) { let title; try { title = t.iframe.contentDocument && t.iframe.contentDocument.title; } catch { } if (title && title !== t.title) { t.title = title; renderTab(t); if (t === active) syncChrome(); } } }, 1500);function attach(tab) {
if (tab.frame || !engine) return;
tab.frame = engine.createFrame(tab.iframe);
tab.frame.addEventListener("urlchange", e => onUrl(tab, e.url));
tab.frame.addEventListener("navigate", () => setLoading(tab, true));
}
function siteInfo(tab) {
if (isInternal(tab.url)) return "Candify page";
if (tab.url.startsWith("http:")) return "Not secure: this site does not use HTTPS";
const r = NET.lastRoute;
if (r === "edge") return "HTTPS. Route: Cloudflare edge (TLS ends at your Worker, not end-to-end)";
if (r) return "HTTPS. Route: " + r + " (TLS runs end-to-end inside your browser)";
return "HTTPS";
}
function openInternal(u) { const t = tabs.find(t => t.url === u); t ? select(t) : makeTab(u); }
function action(a) {
if (a === "newtab") { makeTab(); $("#nt-input").focus(); }
if (a === "dup" && active) makeTab(active.url);
if (a === "reopen" && closed.length) makeTab(closed.pop());
if (a === "blank") openBlank();
if (a === "blob") openBlob();
if (a === "fullscreen") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
if (a === "history") openInternal(HISTORY);
if (a === "bookmarks") openInternal(BOOKMARKS);
if (a === "diag") openInternal(DIAG);
if (a === "settings") openSettings();
if (a === "speedster") window.open(SPEEDSTER, "_blank", "noopener");
if (a === "engine") $("#engine-menu").classList.toggle("show");
}
const parseCloak = v => { if (!v) return null; const i = v.indexOf("|"); return i < 0 ? { title: v, icon: "icon.svg" } : { title: v.slice(0, i), icon: v.slice(i + 1) }; };
function cloakInfo() {
if (settings.hideTab) return { title: "\u200b", icon: BLANK_ICON };
let c = parseCloak(settings.cloak) || {};
if (blurred && settings.blurCloak) c = parseCloak(settings.blurPreset) || c;
const title = (blurred && settings.blurCloak) ? c.title : settings.tabTitle || c.title || "";
const icon = (blurred && settings.blurCloak) ? c.icon : settings.tabIcon || c.icon || "";
return title || icon ? { title: title || "Candify", icon: icon || "icon.svg" } : null;
}
function applyCloak() {
const c = cloakInfo();
$("#favicon").href = c ? c.icon : "icon.svg";
syncChrome();
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const FRAME_ALLOW = "fullscreen; autoplay; clipboard-read; clipboard-write; encrypted-media; picture-in-picture; gamepad; camera; microphone";
function openBlank() {
const w = window.open("about:blank", "_blank");
if (!w) { toast("Allow pop-ups to open in about:blank"); return false; }
const c = cloakInfo();
w.document.title = c ? c.title : "Candify";
const link = w.document.createElement("link");
link.rel = "icon";
link.href = c ? c.icon : new URL("icon.svg", location.href).href;
w.document.head.append(link);
const f = w.document.createElement("iframe");
f.src = location.href.split("#")[0] + "#noblank";
f.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;margin:0";
f.allow = FRAME_ALLOW;
w.document.body.style.margin = "0";
w.document.body.append(f);
location.replace(settings.panicUrl || "https://classroom.google.com/");
return true;
}
function openBlob() {
const c = cloakInfo();
const icon = c && /^(https?:|data:)/.test(c.icon) ? c.icon : new URL("icon.svg", location.href).href;
const html = '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(c ? c.title : "Candify") + '</title><link rel="icon" href="' + esc(icon) + '"></head><body style="margin:0;background:#140a1c"><iframe src="' + esc(location.href.split("#")[0] + "#noblank") + '" allow="' + FRAME_ALLOW + '" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>';
const u = URL.createObjectURL(new Blob([html], { type: "text/html" }));
const w = window.open(u, "_blank");
if (!w) { URL.revokeObjectURL(u); toast("Allow pop-ups to open in a blob page"); return false; }
setTimeout(() => URL.revokeObjectURL(u), 60000);
location.replace(settings.panicUrl || "https://classroom.google.com/");
return true;
}
setInterval(() => {
const b = !document.hasFocus();
if (b === blurred) return;
blurred = b;
if (settings.blurCloak) applyCloak();
$("#blanker").classList.toggle("show", b && settings.blankOnBlur);
}, 400);
setInterval(() => {
const m = +settings.freeze;
if (!m) return;
for (const t of tabs) if (t !== active && !t.frozen && !t.loading && !isInternal(t.url) && t.frame && Date.now() - (t.seen || 0) > m * 60000) { t.frozen = true; try { t.iframe.src = "about:blank"; } catch { } }
}, 30000);
const NET = { q: "good", rtt: 0, edge: null, chain: [], lastRoute: "", lastOk: 0, lastErr: 0, reqs: 0, fails: 0, bytes: 0, ttfbSum: 0, blocked: 0, win: [], errors: [], routes: {}, caps: null, sw: null, long: 0 };
CDY.net = NET;
const routeStat = r => NET.routes[r] || (NET.routes[r] = { n: 0, ttfb: 0, bytes: 0, err: 0 });
let painting = false;
const paintNet = () => { if (painting) return; painting = true; requestAnimationFrame(() => { painting = false; netPaint(); if (active && active.url === DIAG) renderDiag(true); }); };
function netPaint() {
const dot = $("#net-dot");
const bad = NET.lastErr && NET.lastErr > NET.lastOk && Date.now() - NET.lastErr < 10000;
dot.className = bad ? "bad" : NET.reqs || NET.chain.length ? (NET.q === "poor" ? "warn" : "ok") : "";
const route = NET.lastRoute || NET.chain[0] || "";
$("#net-txt").textContent = route ? route + (NET.rtt ? " · " + NET.rtt + " ms" : "") : "";
dot.title = "Network: " + (route || "idle") + (NET.rtt ? ", edge latency " + NET.rtt + " ms (" + NET.q + ")" : "") + ". Click for diagnostics.";
}
try {
const bc = new BroadcastChannel("candify-net");
bc.onmessage = e => {
const m = e.data;
if (m.k === "req") { NET.reqs++; NET.bytes += m.bytes; NET.ttfbSum += m.ttfb; NET.lastRoute = m.route; NET.lastOk = Date.now(); const r = routeStat(m.route); r.n++; r.ttfb += m.ttfb; r.bytes += m.bytes; NET.win.push([Date.now(), m.bytes]); if (NET.win.length > 500) NET.win.shift(); }
else if (m.k === "err") { NET.fails++; NET.lastErr = m.t; routeStat(m.route).err++; NET.errors.unshift(m); if (NET.errors.length > 30) NET.errors.length = 30; }
else if (m.k === "q") { const was = NET.q; NET.q = m.q; NET.rtt = m.rtt; if (was !== m.q) postSwConfig(); }
else if (m.k === "blocked") NET.blocked++;
else if (m.k === "ready") { NET.edge = m.edge; NET.caps = m.caps; NET.chain = m.chain; }
paintNet();
};
const sbc = new BroadcastChannel("candify-sw");
sbc.onmessage = e => { if (e.data && e.data.k === "sw") { NET.sw = e.data; if (active && active.url === DIAG) paintNet(); } };
} catch { }
try { new PerformanceObserver(l => { for (const x of l.getEntries()) NET.long += x.duration; }).observe({ entryTypes: ["longtask"] }); } catch { }
const throughput = () => { const now = Date.now(); let n = 0; for (const [t, b] of NET.win) if (now - t < 10000) n += b; return n / 10; };
async function setTransport() {
const o = netOptions();
const t = settings.transport;
if (t === "kandikane") return conn.setTransport(base + "net.mjs", [o]);
const seg = (o.route === "socks5" || o.route === "tor") ? "r-" + o.route + "/" : "";
const wisp = seg ? wsOf(new URL(o.server).origin) + "/wisp/" + seg + (o.key ? "k-" + o.key + "/" : "") : o.endpoints[0];
return conn.setTransport(base + "transports/" + t + "/index.mjs", [t === "libcurl" ? { wisp, connections: [80, 60, 10] } : { wisp }]);
}
const DBS_KEEP = new Set();
async function wipeSite() {
try { for (const d of await indexedDB.databases()) if (d.name && !DBS_KEEP.has(d.name)) await new Promise(r => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }); } catch { }
try { for (const k of await caches.keys()) await caches.delete(k); } catch { }
}
async function clearData(kind) {
if (kind === "history") { hist = []; store.set("history", hist); toast("History cleared"); if (active && active.url === HISTORY) renderHistory(); return; }
if (kind === "cache") { try { for (const k of await caches.keys()) if (k.startsWith("cdy-assets-")) await caches.delete(k); } catch { } try { const r = engine && engine.reg && engine.reg.active; r && r.postMessage({ cdy: "purge" }); } catch { } toast("Cache cleared"); return; }
if (kind === "site") { await wipeSite(); toast("Cookies and site data cleared"); return location.reload(); }
if (kind === "all") {
try { localStorage.clear(); sessionStorage.clear(); } catch { }
await wipeSite();
try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { }
location.reload();
}
}
function renderBookmarkManager() {
const box = $("#bm-list");
box.innerHTML = "";
if (!bookmarks.length) box.innerHTML = '<p class="empty">No bookmarks yet. Press the star in the address bar to add one.</p>';
bookmarks.forEach((b, i) => {
const row = document.createElement("div");
row.className = "bm-row";
row.innerHTML = '<input class="bt" spellcheck="false"><input class="bu" spellcheck="false"><button class="btn ghost open">Open</button><button class="btn ghost del">Delete</button>';
row.querySelector(".bt").value = b.title;
row.querySelector(".bu").value = b.url;
const save = () => { const u = safeUrl(row.querySelector(".bu").value.trim()); if (!u) { toast("Bookmark address must be an http or https URL"); row.querySelector(".bu").value = b.url; return; } b.title = row.querySelector(".bt").value.trim() || u; b.url = u; store.set("bookmarks", bookmarks); renderBookmarks(); };
row.querySelector(".bt").onchange = save;
row.querySelector(".bu").onchange = save;
row.querySelector(".open").onclick = () => makeTab(b.url);
row.querySelector(".del").onclick = () => { bookmarks.splice(i, 1); store.set("bookmarks", bookmarks); renderBookmarks(); renderBookmarkManager(); syncChrome(); };
box.append(row);
});
}
$("#bm-export").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(bookmarks, null, 1)], { type: "application/json" })); a.download = "candify-bookmarks.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
$("#bm-import").onchange = async e => {
const f = e.target.files[0];
e.target.value = "";
if (!f) return;
try {
const data = JSON.parse(await f.text());
let n = 0;
for (const b of Array.isArray(data) ? data : []) { const u = b && typeof b.url === "string" ? safeUrl(b.url) : null; if (u && !bookmarks.some(x => x.url === u)) { bookmarks.push({ title: String(b.title || u).slice(0, 200), url: u }); n++; } }
store.set("bookmarks", bookmarks);
renderBookmarks();
renderBookmarkManager();
toast("Imported " + n + " bookmark" + (n === 1 ? "" : "s"));
} catch { toast("That file is not a bookmark export"); }
};
function renderEngineMenu() {
const box = $("#engine-menu");
box.innerHTML = "";
for (const id of ["kandikane", "scramjet", "ultraviolet"]) {
const b = document.createElement("button");
b.innerHTML = "<span></span><kbd></kbd>";
b.querySelector("span").textContent = ENGINES[id].name;
b.querySelector("kbd").textContent = engine && engine.id === id ? "active" : "";
b.onclick = () => { box.classList.remove("show"); if (engine && engine.id === id && settings.engine === id) return; settings.engine = id; saveSettings(); toast("Switching to " + ENGINES[id].name + "..."); setTimeout(() => location.reload(), 350); };
box.append(b);
}
const a = document.createElement("button");
a.innerHTML = "<span>Automatic</span><kbd>" + (settings.engine === "auto" ? "on" : "") + "</kbd>";
a.onclick = () => { box.classList.remove("show"); settings.engine = "auto"; saveSettings(); toast("Switching to automatic engine selection..."); setTimeout(() => location.reload(), 350); };
box.append(a);
}
$("#engine-badge").onclick = e => { e.stopPropagation(); renderEngineMenu(); $("#engine-menu").classList.toggle("show"); };
document.addEventListener("click", e => { if (!e.target.closest("#engine-menu") && !e.target.closest("#engine-badge")) $("#engine-menu").classList.remove("show"); });
$("#net-badge").onclick = () => openInternal(DIAG);
function applyAll() {
document.body.classList.toggle("gpu", !!settings.gpu);
applyCloak();
renderBookmarks();
postSwConfig();
}
async function boot() {
if (settings.launch !== "none" && window.top === window && !location.hash.includes("noblank") && (settings.launch === "blob" ? openBlob() : openBlank())) return;
if (location.hash.includes("noblank")) history.replaceState(null, "", location.pathname + location.search);
if (settings.sessionOnly) { let fresh = false; try { fresh = !sessionStorage.getItem("cdy:alive"); sessionStorage.setItem("cdy:alive", "1"); } catch { } if (fresh) await wipeSite(); }
applyAll();
const saved = store.get("tabs", null);
const list = saved && saved.list && saved.list.length ? saved.list : [NEWTAB];
for (const u of list) makeTab(u, false);
select(tabs[Math.min(Math.max(saved ? saved.active : 0, 0), tabs.length - 1)]);
$("#engine-badge span").textContent = "starting";
const order = settings.engine === "auto" ? [store.get("lastEngine", "kandikane"), "kandikane", "scramjet", "ultraviolet"].filter((v, i, a) => ENGINES[v] && a.indexOf(v) === i) : [settings.engine];
for (const id of order) {
try { engine = await startEngine(id); CDY.engine = engine; break; } catch (e) { console.error(e); }
}
if (!engine) {
const msg = CDY.errors[0] ? CDY.errors[0].msg : "unknown error";
$("#engine-badge span").textContent = "failed";
$("#nt-status").textContent = "Engine failed to start: " + msg;
toast("Engine failed to start: " + msg);
return;
}
store.set("lastEngine", engine.id);
$("#engine-badge span").textContent = engine.name;
try { await setTransport(); } catch (e) { reportError("transport", e); toast("Network transport failed: " + (e && e.message || e)); }
ready = true;
for (const t of tabs) attach(t);
for (const t of tabs) { const p = t.pending; if (p) { delete t.pending; navigate(t, p); } }
syncChrome();
renderBookmarks();
postSwConfig();
const st = $("#nt-status");
st.textContent = engine.name + " ready" + (CDY.errors.length && settings.engine === "auto" && engine.id !== order[0] ? " (fell back from " + ENGINES[order[0]].name + ")" : "");
autoResume();
}
