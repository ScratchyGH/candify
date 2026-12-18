import test from "node:test";
import assert from "node:assert/strict";
import { packet, u32, readId, parseConnect, connectPayload, CONNECT, CONTINUE, bytes } from "../worker/proto.js";
test("packet layout round trips", () => {
const p = packet(CONNECT, 0xdeadbeef, connectPayload("example.com", 443));
assert.equal(p[0], CONNECT);
assert.equal(readId(p), 0xdeadbeef);
assert.deepEqual(parseConnect(p.subarray(5)), { kind: 1, port: 443, host: "example.com" });
});
test("continue carries little endian buffer size", () => {
const p = packet(CONTINUE, 7, u32(1024));
assert.equal(new DataView(p.buffer).getUint32(5, true), 1024);
});
test("bytes handles views and strings", () => {
assert.equal(bytes("x"), null);
assert.equal(bytes(new Uint8Array([1, 2]).buffer).length, 2);
});
test("short connect payload is rejected", () => {
assert.equal(parseConnect(new Uint8Array([1, 2])), null);
});
