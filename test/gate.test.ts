import assert from "node:assert/strict";
import { test } from "node:test";
import { callerAddress, callerKey, gate, MemoryLimiter } from "../src/gate.ts";
import { MemoryKv, today } from "../src/kv.ts";
import { DEFAULT_SETTINGS, mergeSettings, type Settings } from "../src/settings.ts";

const MINUTE = 60_000;
/** A clock the test moves by hand. */
const clock = (start = Date.parse("2026-12-03T06:00:00Z")) => {
  let t = start;
  return { now: () => t, add: (ms: number) => void (t += ms) };
};
const settingsWith = (over: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...over });

test("caller key: a salted hash of the client's address, never the address", () => {
  const key = callerKey(new Headers({ "x-real-ip": "203.0.113.7" }), "salt-1");
  assert.match(key, /^[0-9a-f]{16}$/);
  assert.ok(!key.includes("203"));
  assert.equal(callerKey(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }), "salt-1"), key, "the first x-forwarded-for address");
  assert.equal(callerKey(new Headers({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" }), "salt-1"), key, "x-real-ip first");
  assert.notEqual(callerKey(new Headers({ "x-real-ip": "203.0.113.7" }), "salt-2"), key, "another salt, another key");
  assert.notEqual(callerKey(new Headers({ "x-real-ip": "203.0.113.8" }), "salt-1"), key);
  assert.equal(callerKey(new Headers(), "s"), callerKey(new Headers(), "s"), "no address: one shared key");
});

test("caller key: an IPv6 caller is its /64, so stepping through its own addresses gains nothing", () => {
  assert.equal(callerAddress("203.0.113.7"), "203.0.113.7");
  assert.equal(callerAddress("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(callerAddress("2001:db8:85a3:12::8a2e:370:7334"), "2001:db8:85a3:12::/64");
  assert.equal(callerAddress("2001:0DB8:85a3:0012:ffff:ffff:ffff:ffff"), "2001:db8:85a3:12::/64");
  assert.equal(callerAddress("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(callerAddress("[2001:db8::1]:443"), "2001:db8:0:0::/64");
  assert.equal(callerAddress("fe80::1%eth0"), "fe80:0:0:0::/64");
  assert.equal(callerAddress("64:ff9b::192.0.2.1"), "64:ff9b:0:0::/64");
  const key = (ip: string) => callerKey(new Headers({ "x-real-ip": ip }), "salt-1");
  assert.equal(key("2001:db8:85a3:12::1"), key("2001:db8:85a3:12:dead:beef:0:2"));
  assert.notEqual(key("2001:db8:85a3:12::1"), key("2001:db8:85a3:13::1"));
});

test("gate: maintenance answers 503 with the notice; a blocked caller 403", async () => {
  const kv = new MemoryKv();
  const limiter = new MemoryLimiter();
  const down = await gate({ settings: async () => settingsWith({ maintenance: { on: true, notice: "Back at 18:00 IST" } }), kv, limiter }, "abc", "mcp");
  assert.deepEqual(down, { ok: false, status: 503, message: "Back at 18:00 IST" });
  const blocked = await gate({ settings: async () => settingsWith({ blocked: { abc: "scraping" } }), kv, limiter }, "abc", "mcp");
  assert.equal(blocked.ok, false);
  assert.equal(!blocked.ok && blocked.status, 403);
  assert.ok(!blocked.ok && !blocked.message.includes("scraping"), "the maintainer's reason is not shown");
  assert.deepEqual(await gate({ settings: async () => settingsWith({ blocked: { other: "x" } }), kv, limiter }, "abc", "mcp"), { ok: true, caller: "abc" });
});

test("gate: 10 tool calls a minute; the 11th waits, with when to retry; set-up messages count apart", async () => {
  const c = clock();
  const kv = new MemoryKv(c.now);
  const deps = { settings: async () => DEFAULT_SETTINGS, kv, limiter: new MemoryLimiter(c.now), now: c.now };
  for (let i = 0; i < 10; i++) {
    assert.equal((await gate(deps, "abc", "mcp")).ok, true, `call ${i + 1}`);
    c.add(1000);
  }
  for (let i = 0; i < 20; i++) assert.equal((await gate(deps, "abc", "setup")).ok, true, "set-up has its own budget");
  assert.equal((await gate(deps, "abc", "web")).ok, true, "so has the website");
  const over = await gate(deps, "abc", "mcp");
  assert.equal(over.ok, false);
  assert.ok(!over.ok && over.status === 429 && over.retryAfter === 50, "the first call leaves the window 60 s after it was made");
  assert.match(!over.ok ? over.message : "", /10 a minute and 400 a day .* 50 s/);
  assert.equal((await gate(deps, "xyz", "mcp")).ok, true, "another caller is not affected");
  assert.equal(await kv.get(`usage:${today(c.now())}:limited_callers`), "1", "the limited caller is counted, once a day");
  await gate(deps, "abc", "mcp");
  assert.equal(await kv.get(`usage:${today(c.now())}:limited_callers`), "1");
  c.add(50_000);
  assert.equal((await gate(deps, "abc", "mcp")).ok, true, "a minute after the first call, one more");
});

test("gate: the day limit, and limits read from the settings", async () => {
  const c = clock();
  const settings = mergeSettings([{ key: "limits", value: { mcp: { perMinute: 100, perDay: 3 } } }]);
  assert.equal(settings.limits.web.perDay, 400, "unset limits keep their defaults");
  const deps = { settings: async () => settings, kv: new MemoryKv(c.now), limiter: new MemoryLimiter(c.now) };
  for (let i = 0; i < 3; i++) {
    assert.equal((await gate(deps, "abc", "mcp")).ok, true);
    c.add(10 * MINUTE);
  }
  const over = await gate(deps, "abc", "mcp");
  assert.ok(!over.ok && over.status === 429);
  assert.equal(!over.ok && over.retryAfter, 24 * 3600 - 30 * 60, "a day after the first call");
});

test("memory Kv: expiry, set if absent, counters and top members", async () => {
  const c = clock();
  const kv = new MemoryKv(c.now);
  assert.equal(await kv.set("lock", "a", { ex: 60, nx: true }), true);
  assert.equal(await kv.set("lock", "b", { ex: 60, nx: true }), false, "taken");
  assert.equal(await kv.get("lock"), "a");
  c.add(61_000);
  assert.equal(await kv.get("lock"), null, "expired");
  assert.equal(await kv.set("lock", "b", { nx: true }), true);
  await kv.del("lock");
  assert.equal(await kv.get("lock"), null);
  assert.equal(await kv.incr("n", 10), 1);
  assert.equal(await kv.incr("n", 10), 2);
  c.add(11_000);
  assert.equal(await kv.incr("n", 10), 1, "a counter starts again after its expiry");
  await kv.zincrby("top", 1, "Pune");
  await kv.zincrby("top", 2, "Bengaluru");
  await kv.zincrby("top", 1, "Pune");
  await kv.zincrby("top", 1, "Delhi");
  assert.deepEqual(await kv.ztop("top", 2), [
    { member: "Pune", score: 2 },
    { member: "Bengaluru", score: 2 },
  ]);
  assert.deepEqual(await kv.ztop("none", 5), []);
});
