import { test, expect } from "bun:test";
import { Watcher, loadState, saveState } from "./server.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = () => join(mkdtempSync(join(tmpdir(), "ms-")), "state.json");

test("counter survives restart (new Watcher, same state file)", () => {
  const p = tmp();
  const a = new Watcher(p);
  a.ingest("m1"); a.ingest("m2"); a.ingest("m2"); // duplicate must not count
  expect(a.messagesSeen).toBe(2);
  const b = new Watcher(p); // simulated restart
  expect(b.messagesSeen).toBe(2);
  expect(b.seen.size).toBe(2);
  b.ingest("m3");
  expect(new Watcher(p).messagesSeen).toBe(3);
});

test("seeds from seen-set size when counter missing/lower (legacy state)", () => {
  const p = tmp();
  saveState(p, { seen: ["a", "b", "c"], messagesSeen: 0 });
  expect(loadState(p).messagesSeen).toBe(3);
  expect(new Watcher(p).messagesSeen).toBe(3);
});

test("counter above seen size is preserved (non-distinct history)", () => {
  const p = tmp();
  saveState(p, { seen: ["a"], messagesSeen: 41 });
  expect(new Watcher(p).messagesSeen).toBe(41);
});

test("missing/corrupt state starts at zero, does not throw", () => {
  expect(new Watcher(tmp()).messagesSeen).toBe(0);
});
