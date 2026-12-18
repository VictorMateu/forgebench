import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { env, trials } = JSON.parse(
  readFileSync(process.argv[2] ?? "pilot.json", "utf8"),
);
console.log(env);
function percentile(values, p) {
  const a = values.toSorted((a, b) => a - b);
  return a[Math.ceil(a.length * p) - 1];
}
function median(values) {
  const a = values.toSorted((a, b) => a - b);
  return ((a[2] + a[3]) / 2).toFixed(2);
}
assert.equal(trials.length, 30);
for (const width of [1, 8])
  for (const mode of width === 1 ? ["rest", "rpc"] : ["rest", "rpc", "batch"]) {
    const group = trials.filter((t) => t.mode === mode && t.width === width);
    assert.deepEqual(
      group.map((t) => t.round),
      [0, 1, 2, 3, 4, 5],
    );
    for (const t of group) {
      assert.equal(t.us.length, 1600 / width);
      assert.equal(t.requests, mode === "batch" ? 200 : 1600);
      assert(t.us.every((n) => n > 0) && t.ms > 0 && t.bytes > 0 && t.rss > 0);
    }
    const rate = group.map((t) => 1600000 / t.ms);
    console.log(
      mode,
      width,
      ...[0.5, 0.95, 0.99].map((p) =>
        median(group.map((t) => percentile(t.us, p) / 1000)),
      ),
      median(rate),
      Math.round(Math.min(...rate)),
      Math.round(Math.max(...rate)),
      median(group.map((t) => t.cpuMs)),
      median(group.map((t) => t.rss / 1048576)),
      median(group.map((t) => t.bytes / 80)),
    );
  }
