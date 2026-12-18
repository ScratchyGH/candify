export const DEFAULT_DENIED_PORTS = [22, 23, 25, 110, 135, 137, 138, 139, 143, 445, 465, 587, 993, 995, 1433, 1521, 2049, 3306, 3389, 5432, 5900, 6379, 9200, 11211, 27017];
export const list = s => String(s || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
export const normHost = h => {
let s = String(h || "").trim().toLowerCase();
if (!s) return "";
if (s.includes(":") && !s.startsWith("[")) s = "[" + s + "]";
try { s = new URL("http://" + s).hostname; } catch { return ""; }
return s.replace(/^\[|\]$/g, "").replace(/\.$/, "");
};
const v4private = (a, b, c) => a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 192 && b === 0 && c === 2) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
export const privateHost = raw => {
const h = normHost(raw);
if (!h) return true;
if (h.includes(":")) {
if (h === "::" || h === "::1" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^ff/.test(h) || h.startsWith("64:ff9b:") || h.startsWith("2001:db8")) return true;
const m = h.match(/^(?:0:0:0:0:0|::)(?::)?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/) || h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
if (m) { const x = parseInt(m[1], 16), y = parseInt(m[2], 16); return v4private(x >> 8, x & 255, y >> 8); }
return false;
}
const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
if (m) return v4private(+m[1], +m[2], +m[3]);
if (!h.includes(".")) return true;
return h === "localhost" || /\.(localhost|local|internal|localdomain|lan|home\.arpa|corp|intranet)$/.test(h);
};
const hostIn = (h, entries) => entries.some(e => h === e || h.endsWith("." + e));
export const blocked = (env, host, self) => {
const h = normHost(host);
if (!h) return true;
if (self && h === normHost(self)) return true;
if (!env.ALLOW_PRIVATE && privateHost(h)) return true;
const allow = list(env.ALLOWED_HOSTS);
if (allow.length && !hostIn(h, allow)) return true;
return hostIn(h, list(env.BLOCKED_HOSTS));
};
export const portDenied = (env, port) => {
const p = Number(port);
if (!Number.isInteger(p) || p < 1 || p > 65535) return true;
if (env.ALLOW_PRIVATE) return false;
const custom = list(env.DENIED_PORTS).map(Number).filter(Boolean);
return (custom.length ? custom : DEFAULT_DENIED_PORTS).includes(p);
};
export const originOk = (req, env, url) => {
const o = req.headers.get("origin");
if (o) {
if (list(env.ALLOWED_ORIGINS).includes(o.toLowerCase())) return true;
try { return new URL(o).host === url.host; } catch { return false; }
}
const site = req.headers.get("sec-fetch-site");
if (site === "same-origin") return true;
return !!env.ALLOW_NO_ORIGIN;
};
export const tokenOk = (env, k) => {
const t = env.ACCESS_TOKEN;
if (!t) return true;
const a = String(k || ""), b = String(t);
let d = a.length ^ b.length;
for (let i = 0; i < b.length; i++) d |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
return d === 0;
};
const buckets = new Map();
export const take = (key, env, cost = 1) => {
const cap = +env.RATE_BURST || 400;
const per = (+env.RATE_PER_MIN || 1200) / 60000;
const now = Date.now();
let b = buckets.get(key);
if (!b) { if (buckets.size > 5000) buckets.clear(); b = { n: cap, t: now }; buckets.set(key, b); }
b.n = Math.min(cap, b.n + (now - b.t) * per);
b.t = now;
if (b.n < cost) return false;
b.n -= cost;
return true;
};
export const resetBuckets = () => buckets.clear();
export const clientIp = req => req.headers.get("cf-connecting-ip") || "0";
export const parseProxy = s => {
const m = String(s || "").trim().match(/^(?:([^:@/]*):([^@/]*)@)?(\[[0-9a-f:]+\]|[^:@/\s]+):(\d{1,5})$/i);
if (!m) return null;
return { user: m[1] ? decodeURIComponent(m[1]) : "", pass: m[2] ? decodeURIComponent(m[2]) : "", host: m[3].replace(/^\[|\]$/g, ""), port: +m[4] };
};
