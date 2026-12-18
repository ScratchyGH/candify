const take = async (r, st, n) => {
while (st.buf.length < n) {
const { value, done } = await r.read();
if (done) throw new Error("socks closed");
const m = new Uint8Array(st.buf.length + value.length);
m.set(st.buf);
m.set(value, st.buf.length);
st.buf = m;
}
const out = st.buf.slice(0, n);
st.buf = st.buf.slice(n);
return out;
};
const REASONS = ["succeeded", "general failure", "not allowed", "network unreachable", "host unreachable", "connection refused", "ttl expired", "command not supported", "address type not supported"];
export const handshake = async (sock, proxy, host, port) => {
const w = sock.writable.getWriter();
const r = sock.readable.getReader();
const st = { buf: new Uint8Array(0) };
const te = new TextEncoder();
const auth = !!(proxy.user || proxy.pass);
try {
await w.write(Uint8Array.from(auth ? [5, 2, 0, 2] : [5, 1, 0]));
const sel = await take(r, st, 2);
if (sel[0] !== 5) throw new Error("not a socks5 server");
if (sel[1] === 2) {
if (!auth) throw new Error("socks5 requires credentials");
const u = te.encode(proxy.user), p = te.encode(proxy.pass);
if (u.length > 255 || p.length > 255) throw new Error("socks5 credentials too long");
await w.write(Uint8Array.from([1, u.length, ...u, p.length, ...p]));
const ar = await take(r, st, 2);
if (ar[1] !== 0) throw new Error("socks5 authentication failed");
} else if (sel[1] !== 0) throw new Error("socks5 method refused");
const h = te.encode(host);
if (h.length > 255) throw new Error("host too long");
await w.write(Uint8Array.from([5, 1, 0, 3, h.length, ...h, port >> 8, port & 255]));
const hd = await take(r, st, 4);
if (hd[0] !== 5) throw new Error("bad socks5 reply");
if (hd[1] !== 0) throw new Error("socks5 " + (REASONS[hd[1]] || "error " + hd[1]));
const tail = hd[3] === 1 ? 6 : hd[3] === 4 ? 18 : hd[3] === 3 ? (await take(r, st, 1))[0] + 2 : 0;
if (!tail) throw new Error("bad socks5 address type");
await take(r, st, tail);
} catch (e) {
try { r.releaseLock(); } catch { }
try { w.releaseLock(); } catch { }
throw e;
}
const early = st.buf;
r.releaseLock();
w.releaseLock();
return early;
};
