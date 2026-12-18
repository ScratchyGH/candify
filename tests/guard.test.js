import test from "node:test";
import assert from "node:assert/strict";
import { privateHost, normHost, blocked, portDenied, originOk, tokenOk, take, resetBuckets, parseProxy } from "../worker/guard.js";
const req = h => ({ headers: new Headers(h) });
test("private and loopback hosts are refused", () => {
for (const h of ["localhost", "127.0.0.1", "10.1.2.3", "192.168.0.9", "172.20.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "foo.local", "svc.internal", "intranet", "224.0.0.1", "::ffff:7f00:1", "[::1]"]) assert.equal(privateHost(h), true, h);
});
test("numeric host tricks are normalised", () => {
for (const h of ["2130706433", "0x7f.1", "017700000001", "127.1", "0177.0.0.1"]) assert.equal(privateHost(h), true, h);
});
test("public hosts pass", () => {
for (const h of ["example.com", "8.8.8.8", "www.youtube.com", "2606:4700:4700::1111", "172.32.0.1"]) assert.equal(privateHost(h), false, h);
});
test("blocklist, allowlist and self", () => {
assert.equal(blocked({ BLOCKED_HOSTS: "bad.com" }, "x.bad.com"), true);
assert.equal(blocked({ BLOCKED_HOSTS: "bad.com" }, "notbad.com"), false);
assert.equal(blocked({ ALLOWED_HOSTS: "good.com" }, "other.com"), true);
assert.equal(blocked({ ALLOWED_HOSTS: "good.com" }, "a.good.com"), false);
assert.equal(blocked({}, "me.workers.dev", "me.workers.dev"), true);
assert.equal(blocked({ ALLOW_PRIVATE: "1" }, "127.0.0.1"), false);
assert.equal(normHost("Example.COM."), "example.com");
});
test("abuse-prone ports are denied", () => {
for (const p of [22, 25, 3306, 6379, 0, 70000, "x"]) assert.equal(portDenied({}, p), true, String(p));
for (const p of [80, 443, 8080, 8443]) assert.equal(portDenied({}, p), false, String(p));
assert.equal(portDenied({ DENIED_PORTS: "8080" }, 8080), true);
assert.equal(portDenied({ DENIED_PORTS: "8080" }, 22), false);
});
test("origin checks", () => {
const url = new URL("https://c.example.dev/edge");
assert.equal(originOk(req({ origin: "https://c.example.dev" }), {}, url), true);
assert.equal(originOk(req({ origin: "https://evil.com" }), {}, url), false);
assert.equal(originOk(req({ origin: "https://evil.com" }), { ALLOWED_ORIGINS: "https://evil.com" }, url), true);
assert.equal(originOk(req({ "sec-fetch-site": "same-origin" }), {}, url), true);
assert.equal(originOk(req({}), {}, url), false);
assert.equal(originOk(req({}), { ALLOW_NO_ORIGIN: "1" }, url), true);
});
test("access token", () => {
assert.equal(tokenOk({}, ""), true);
assert.equal(tokenOk({ ACCESS_TOKEN: "abc" }, "abc"), true);
assert.equal(tokenOk({ ACCESS_TOKEN: "abc" }, "abd"), false);
assert.equal(tokenOk({ ACCESS_TOKEN: "abc" }, ""), false);
});
test("rate limiter drains and refuses", () => {
resetBuckets();
const env = { RATE_BURST: "5", RATE_PER_MIN: "1" };
let ok = 0;
for (let i = 0; i < 10; i++) if (take("k", env)) ok++;
assert.equal(ok, 5);
assert.equal(take("other", env), true);
});
test("proxy string parsing", () => {
assert.deepEqual(parseProxy("host.tld:1080"), { user: "", pass: "", host: "host.tld", port: 1080 });
assert.deepEqual(parseProxy("u:p%40ss@h.tld:9050"), { user: "u", pass: "p@ss", host: "h.tld", port: 9050 });
assert.equal(parseProxy("nope"), null);
assert.equal(parseProxy(""), null);
});
