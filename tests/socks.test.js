import test from "node:test";
import assert from "node:assert/strict";
import { handshake } from "../worker/socks.js";
const fake = reply => {
const sent = [];
let feed;
const readable = new ReadableStream({ start(c) { feed = c; } });
const writable = new WritableStream({ write(ch) { sent.push(Uint8Array.from(ch)); const r = reply(sent); if (r) feed.enqueue(Uint8Array.from(r)); } });
return { sock: { readable, writable }, sent };
};
test("no-auth connect with domain name", async () => {
const f = fake(s => s.length === 1 ? [5, 0] : s.length === 2 ? [5, 0, 0, 1, 1, 2, 3, 4, 0, 80] : null);
const early = await handshake(f.sock, { user: "", pass: "" }, "example.onion", 443);
assert.equal(early.length, 0);
assert.deepEqual([...f.sent[0]], [5, 1, 0]);
const c = f.sent[1];
assert.deepEqual([...c.slice(0, 4)], [5, 1, 0, 3]);
assert.equal(c[4], 13);
assert.equal(new TextDecoder().decode(c.slice(5, 18)), "example.onion");
assert.equal((c[18] << 8) | c[19], 443);
});
test("username and password auth", async () => {
const f = fake(s => s.length === 1 ? [5, 2] : s.length === 2 ? [1, 0] : s.length === 3 ? [5, 0, 0, 3, 1, 97, 0, 80] : null);
await handshake(f.sock, { user: "bob", pass: "pw" }, "a.com", 80);
assert.deepEqual([...f.sent[0]], [5, 2, 0, 2]);
assert.deepEqual([...f.sent[1]], [1, 3, 98, 111, 98, 2, 112, 119]);
});
test("failed auth rejects", async () => {
const f = fake(s => s.length === 1 ? [5, 2] : [1, 1]);
await assert.rejects(handshake(f.sock, { user: "a", pass: "b" }, "a.com", 80), /authentication failed/);
});
test("refused connection reports the reason", async () => {
const f = fake(s => s.length === 1 ? [5, 0] : [5, 5, 0, 1, 0, 0, 0, 0, 0, 0]);
await assert.rejects(handshake(f.sock, { user: "", pass: "" }, "a.com", 80), /connection refused/);
});
test("early bytes after the reply are returned", async () => {
const f = fake(s => s.length === 1 ? [5, 0] : [5, 0, 0, 1, 0, 0, 0, 0, 0, 0, 9, 9]);
const early = await handshake(f.sock, { user: "", pass: "" }, "a.com", 80);
assert.deepEqual([...early], [9, 9]);
});
