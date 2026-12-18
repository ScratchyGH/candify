import http from "node:http";
import net from "node:net";
import zlib from "node:zlib";
import assert from "node:assert/strict";
const W = process.env.WORKER || "http://localhost:8787";
const WS = W.replace(/^http/, "ws");
const body = "hello candify ".repeat(500);
const web = http.createServer((req, res) => { res.setHeader("content-type", "text/plain"); res.setHeader("x-seen-range", req.headers.range || ""); if (req.headers.range) { res.statusCode = 206; res.setHeader("content-range", "bytes 0-9/" + body.length); return res.end(body.slice(0, 10)); } res.setHeader("set-cookie", ["a=1", "b=2"]); res.end(body); }).listen(9000);
const echo = net.createServer(s => s.on("data", d => s.write(d))).listen(9001);
const hits = [];
const socks = net.createServer(s => {
let stage = 0;
s.on("data", d => {
if (stage === 0) { s.write(Buffer.from([5, 0])); stage = 1; return; }
if (stage === 1) { const n = d[4]; const host = d.slice(5, 5 + n).toString(); const port = d.readUInt16BE(5 + n); hits.push(host + ":" + port); const up = net.connect(port, host === "localhost" ? "127.0.0.1" : host, () => { s.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); s.pipe(up); up.pipe(s); }); up.on("error", () => s.destroy()); s.removeAllListeners("data"); stage = 2; }
});
}).listen(1080);
const edge = async (d, extra = {}) => fetch(W + "/edge", { headers: { "x-cdy-d": encodeURIComponent(JSON.stringify(d)), ...extra }, redirect: "manual" });
const wisp = (path, text) => new Promise((resolve, reject) => {
const ws = new WebSocket(WS + path);
ws.binaryType = "arraybuffer";
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const pkt = (t, id, p) => Buffer.concat([Buffer.from([t]), u32(id), p]);
let state = 0;
const timer = setTimeout(() => { ws.close(); reject(new Error("wisp timeout " + path)); }, 8000);
ws.onmessage = e => {
const b = Buffer.from(e.data);
if (state === 0 && b[0] === 3) { state = 1; const host = Buffer.from("127.0.0.1"); const c = Buffer.concat([Buffer.from([1, 9001 & 255, 9001 >> 8]), host]); ws.send(pkt(1, 1, c)); ws.send(pkt(2, 1, Buffer.from(text))); return; }
if (b[0] === 2) { clearTimeout(timer); ws.close(); resolve(b.slice(5).toString()); }
if (b[0] === 4) { clearTimeout(timer); ws.close(); reject(new Error("closed reason " + b[5])); }
};
ws.onerror = () => { clearTimeout(timer); reject(new Error("ws error " + path)); };
});
let fail = 0;
const t = async (name, f) => { try { await f(); console.log("ok   " + name); } catch (e) { fail++; console.log("FAIL " + name + ": " + e.message); } };
await t("capabilities lists socks5 backend", async () => { const j = await (await fetch(W + "/capabilities")).json(); assert.equal(j.routes.socks5, true); assert.equal(j.routes.tor, false); });
await t("edge relays status, headers and cookies", async () => { const r = await edge({ u: "http://127.0.0.1:9000/", m: "GET", h: {} }); assert.equal(r.headers.get("x-cdy-status"), "200"); const h = JSON.parse(r.headers.get("x-cdy-headers")); assert.deepEqual(h["set-cookie"], ["a=1", "b=2"]); assert.equal(await r.text(), body); });
await t("edge gzips text when asked and the browser can decode it", async () => { const r = await edge({ u: "http://127.0.0.1:9000/", m: "GET", h: {}, z: "gzip" }); assert.equal(r.headers.get("content-encoding"), "gzip"); assert.equal(r.headers.get("x-cdy-gz"), "1"); const raw = Buffer.from(await r.arrayBuffer()); assert.equal(raw[0], 0x1f); assert.ok(raw.length < body.length / 10); assert.equal(zlib.gunzipSync(raw).toString(), body); });
await t("edge passes Range through and reports 206", async () => { const r = await edge({ u: "http://127.0.0.1:9000/", m: "GET", h: { range: "bytes=0-9" }, z: "gzip" }); assert.equal(r.headers.get("x-cdy-status"), "206"); assert.equal((await r.arrayBuffer()).byteLength, 10); assert.equal(r.headers.get("content-encoding"), null); });
await t("edge refuses non-http schemes and credentials", async () => { assert.equal((await edge({ u: "file:///etc/passwd", m: "GET", h: {} })).status, 400); assert.equal((await edge({ u: "http://a:b@127.0.0.1:9000/", m: "GET", h: {} })).status, 400); });
await t("edge refuses its own host", async () => { assert.equal((await edge({ u: W + "/capabilities", m: "GET", h: {} })).status, 403); });
await t("wisp direct route echoes through a real TCP socket", async () => assert.equal(await wisp("/wisp/", "ping-direct"), "ping-direct"));
await t("wisp socks5 route goes through the SOCKS5 server", async () => { hits.length = 0; assert.equal(await wisp("/wisp/r-socks5/", "ping-socks"), "ping-socks"); assert.ok(hits.includes("127.0.0.1:9001"), "socks server saw " + hits.join()); });
await t("wisp tor route is refused when not configured", async () => { await assert.rejects(wisp("/wisp/r-tor/", "x")); });
await t("diag websocket echoes", async () => { await new Promise((res, rej) => { const ws = new WebSocket(WS + "/diag/ws"); ws.onopen = () => ws.send("a"); ws.onmessage = e => { try { assert.equal(e.data, "a"); res(); } catch (x) { rej(x); } ws.close(); }; ws.onerror = () => rej(new Error("ws error")); }); });
await t("rate limiting eventually answers 429", async () => { let n429 = 0; for (let i = 0; i < 40; i++) { const r = await fetch(W + "/diag/bytes?n=8388608", { headers: { origin: W } }); await r.body.cancel(); if (r.status === 429) n429++; } assert.ok(n429 > 0, "no 429 seen"); });
web.close(); echo.close(); socks.close();
console.log(fail ? fail + " failed" : "all passed");
process.exit(fail ? 1 : 0);
