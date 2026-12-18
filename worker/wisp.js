import { connect } from "cloudflare:sockets";
import { DurableObject } from "cloudflare:workers";
import { CONNECT, DATA, CONTINUE, CLOSE, enc, u32, packet, bytes, readId, connectPayload, parseConnect } from "./proto.js";
import { blocked, portDenied, parseProxy } from "./guard.js";
import { handshake } from "./socks.js";
const BUF = 1024;
const ACK = 64;
const TIMEOUT = 8000;
const PING = 25000;
const shut = s => { try { const p = s && s.close(); if (p && p.catch) p.catch(() => { }); } catch { } };
const transient = e => /lost|reset|network|internal/i.test(String(e && e.message || e));
export const proxyFor = (env, route) => route === "socks5" ? parseProxy(env.SOCKS5_PROXY) : route === "tor" ? parseProxy(env.TOR_PROXY) : null;
export const openSocket = async (env, host, port, route) => {
const px = proxyFor(env, route);
if (route && !px) throw new Error("route unavailable");
const target = px || { host, port };
const sock = connect({ hostname: target.host, port: target.port }, { secureTransport: "off", allowHalfOpen: false });
sock.closed.catch(() => { });
let timer;
const work = (async () => {
await sock.opened;
return px ? await handshake(sock, px, host, port) : new Uint8Array(0);
})();
try {
const early = await Promise.race([work, new Promise((_, rej) => timer = setTimeout(() => rej(new Error("timeout")), TIMEOUT))]);
return { sock, early };
} catch (e) { shut(sock); throw e; }
finally { clearTimeout(timer); }
};
const release = (env, ip, lease) => { if (!lease || !env.LIMITER) return; try { const p = env.LIMITER.get(env.LIMITER.idFromName(ip)).release(lease); if (p && p.catch) p.catch(() => { }); } catch { } };
export class Wisp extends DurableObject {
async fetch(req) {
const pair = new WebSocketPair();
const ws = pair[1];
ws.binaryType = "arraybuffer";
ws.accept();
const url = new URL(req.url);
const ip = req.headers.get("x-cdy-ip") || "0";
const lease = req.headers.get("x-cdy-lease") || "";
const route = req.headers.get("x-cdy-route") || "";
const m = url.pathname.match(/^\/wisp\/([^/]+):(\d+)$/);
const done = () => release(this.env, ip, lease);
if (m) new Direct(ws, this.env, decodeURIComponent(m[1]), +m[2], url.hostname, route, done).start();
else new Session(ws, this.env, !!req.headers.get("x-cdy-hop"), url.hostname, route, done).start();
return new Response(null, { status: 101, webSocket: pair[0] });
}
}
export class Limiter extends DurableObject {
constructor(s, env) { super(s, env); this.leases = new Map(); this.hits = []; this.seq = 0; }
acquire(max, perMin) {
const now = Date.now();
this.hits = this.hits.filter(t => now - t < 60000);
for (const [k, t] of this.leases) if (now - t > 10800000) this.leases.delete(k);
if (this.leases.size >= max || this.hits.length >= perMin) return "";
const id = String(++this.seq);
this.hits.push(now);
this.leases.set(id, now);
return id;
}
release(id) { this.leases.delete(id); }
}
class Direct {
constructor(ws, env, host, port, self, route, done) { this.ws = ws; this.env = env; this.host = host; this.port = port; this.self = self; this.route = route; this.done = done; this.queue = []; this.writer = null; this.dead = false; }
start() {
this.ws.addEventListener("message", e => { const b = bytes(e.data); if (!b) return; if (this.writer) this.writer.write(b).catch(() => this.end()); else this.queue.push(b.slice()); });
this.ws.addEventListener("close", () => this.end());
this.ws.addEventListener("error", () => this.end());
this.open();
}
async open() {
if (portDenied(this.env, this.port) || blocked(this.env, this.host, this.self)) return this.end();
let got;
try { got = await openSocket(this.env, this.host, this.port, this.route); } catch { return this.end(); }
this.sock = got.sock;
if (this.dead) return shut(this.sock);
if (got.early.length) this.ws.send(got.early);
this.writer = this.sock.writable.getWriter();
this.writer.closed.catch(() => { });
for (const b of this.queue.splice(0)) this.writer.write(b).catch(() => this.end());
const reader = this.sock.readable.getReader();
reader.closed.catch(() => { });
try { for (;;) { const { value, done } = await reader.read(); if (done || this.dead) break; if (value && value.byteLength) this.ws.send(value); } } catch { }
this.end();
}
end() { if (this.dead) return; this.dead = true; this.done(); try { this.writer && this.writer.close().catch(() => { }); } catch { } shut(this.sock); try { this.ws.close(1000); } catch { } }
}
class Session {
constructor(ws, env, hop, self, route, done) {
this.ws = ws;
this.hop = hop;
this.env = env;
this.self = self;
this.route = route;
this.done = done;
this.max = Math.max(8, +env.MAX_STREAMS || 200);
this.streams = new Map();
this.up = null;
this.upQueue = [];
this.dead = false;
}
start() {
this.ws.addEventListener("message", e => this.onMessage(e.data));
this.ws.addEventListener("close", () => this.shutdown());
this.ws.addEventListener("error", () => this.shutdown());
this.send(packet(CONTINUE, 0, u32(BUF)));
this.ping = setInterval(() => this.send(packet(CONTINUE, 0, u32(BUF))), PING);
}
send(p) { if (this.dead) return; try { this.ws.send(p); } catch { this.shutdown(); } }
shutdown() {
if (this.dead) return;
this.dead = true;
this.done();
clearInterval(this.ping);
for (const st of [...this.streams.values()]) this.close(st, 2, false);
if (this.up && this.up !== "pending") try { this.up.close(1000); } catch { }
try { this.ws.close(1000); } catch { }
}
onMessage(data) {
const b = bytes(data);
if (!b || b.byteLength < 5) return;
const type = b[0];
const id = readId(b);
const payload = b.subarray(5);
if (type === CONNECT) return this.onConnect(id, payload);
const st = this.streams.get(id);
if (!st) return;
if (type === DATA) return this.onData(st, payload, b);
if (type === CLOSE) {
if (st.mode === "up") this.upSend(b);
return this.close(st, payload[0] || 2, false);
}
}
onConnect(id, payload) {
const c = parseConnect(payload);
if (id === 0 || this.streams.has(id) || !c) return this.send(packet(CLOSE, id, [0x41]));
if (c.kind !== 1 || !c.host || !c.port) return this.send(packet(CLOSE, id, [0x41]));
if (portDenied(this.env, c.port) || blocked(this.env, c.host, this.self)) return this.send(packet(CLOSE, id, [0x48]));
if (this.streams.size >= this.max) return this.send(packet(CLOSE, id, [0x49]));
const st = { id, host: c.host, port: c.port, mode: "wait", queue: [], recv: 0, done: 0, acked: 0, chain: Promise.resolve(), closed: false, sock: null, writer: null };
this.streams.set(id, st);
this.open(st);
}
async open(st) {
let got, err;
for (let i = 0; i < 2 && !got && !st.closed; i++) {
try { got = await openSocket(this.env, st.host, st.port, this.route); } catch (e) { err = e; if (!transient(e)) break; }
}
if (!got) {
if (st.closed) return;
if (this.env.UPSTREAM_WISP && !this.hop && !this.route) return this.viaUpstream(st);
const msg = String(err && err.message || err).toLowerCase();
return this.close(st, msg.includes("timeout") ? 0x43 : msg.includes("refused") ? 0x44 : 0x42, true);
}
if (st.closed) return shut(got.sock);
st.sock = got.sock;
st.writer = got.sock.writable.getWriter();
st.writer.closed.catch(() => { });
st.mode = "tcp";
if (got.early.length) this.send(packet(DATA, st.id, got.early));
for (const chunk of st.queue) this.write(st, chunk);
st.queue = [];
this.pump(st);
}
async pump(st) {
const reader = st.sock.readable.getReader();
reader.closed.catch(() => { });
try {
for (;;) {
const { value, done } = await reader.read();
if (done || st.closed) break;
if (value && value.byteLength) this.send(packet(DATA, st.id, value));
}
} catch { }
this.close(st, 2, true);
}
onData(st, payload, raw) {
if (st.closed) return;
if (st.mode === "up") return this.upSend(raw);
st.recv++;
if (st.mode === "wait") return st.queue.push(payload.slice());
this.write(st, payload);
}
write(st, chunk) {
st.chain = st.chain.then(() => st.closed ? null : st.writer.write(chunk)).then(() => {
st.done++;
if (st.done - st.acked >= ACK) { st.acked = st.done; this.send(packet(CONTINUE, st.id, u32(Math.max(0, BUF - (st.recv - st.done))))); }
}).catch(() => this.close(st, 0x03, true));
}
close(st, reason, notify) {
if (st.closed) return;
st.closed = true;
this.streams.delete(st.id);
if (st.writer) st.writer.close().catch(() => { });
if (st.sock) shut(st.sock);
if (notify) this.send(packet(CLOSE, st.id, [reason]));
}
async upstream() {
if (this.up && this.up !== "pending") return this.up;
if (this.up === "pending") return new Promise(r => this.upQueue.push(r));
this.up = "pending";
try {
const res = await fetch(this.env.UPSTREAM_WISP.replace(/^ws/, "http"), { headers: { Upgrade: "websocket", "x-cdy-hop": "1" } });
const ws = res.webSocket;
if (!ws) throw new Error("no upgrade");
ws.binaryType = "arraybuffer";
ws.accept();
ws.addEventListener("message", e => this.onUpstream(e.data));
const lost = () => { this.up = null; for (const st of [...this.streams.values()]) if (st.mode === "up") this.close(st, 0x03, true); };
ws.addEventListener("close", lost);
ws.addEventListener("error", lost);
this.up = ws;
} catch { this.up = null; }
for (const r of this.upQueue.splice(0)) r(this.up);
return this.up;
}
upSend(p) { if (this.up && this.up !== "pending") try { this.up.send(p); } catch { } }
async viaUpstream(st) {
const ws = await this.upstream();
if (st.closed) return;
if (!ws) return this.close(st, 0x42, true);
st.mode = "up";
this.upSend(packet(CONNECT, st.id, connectPayload(st.host, st.port)));
for (const chunk of st.queue) this.upSend(packet(DATA, st.id, chunk));
st.queue = [];
}
onUpstream(data) {
data = bytes(data);
if (!data || data.byteLength < 5) return;
const type = data[0];
const id = readId(data);
if (id === 0) return;
const st = this.streams.get(id);
if (!st || st.mode !== "up") return;
this.send(data);
if (type === CLOSE) { st.closed = true; this.streams.delete(id); }
}
}
