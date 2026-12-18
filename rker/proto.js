export const CONNECT = 1, DATA = 2, CONTINUE = 3, CLOSE = 4;
export const enc = new TextEncoder();
export const dec = new TextDecoder();
export const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
export const packet = (type, id, payload) => {
if (Array.isArray(payload)) payload = Uint8Array.from(payload);
const len = payload ? payload.byteLength : 0;
const p = new Uint8Array(5 + len);
p[0] = type;
new DataView(p.buffer).setUint32(1, id, true);
if (len) p.set(payload instanceof Uint8Array ? payload : new Uint8Array(payload), 5);
return p;
};
export const bytes = d => typeof d === "string" ? null : d instanceof Uint8Array ? d : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
export const readId = b => (b[1] | (b[2] << 8) | (b[3] << 16) | (b[4] << 24)) >>> 0;
export const connectPayload = (host, port) => {
const h = enc.encode(host);
const b = new Uint8Array(3 + h.byteLength);
b[0] = 1;
b[1] = port & 255;
b[2] = port >> 8;
b.set(h, 3);
return b;
};
export const parseConnect = payload => {
if (payload.byteLength < 4) return null;
return { kind: payload[0], port: payload[1] | (payload[2] << 8), host: dec.decode(payload.subarray(3)).trim() };
};
