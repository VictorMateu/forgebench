import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { env, dbCalls, trials } = JSON.parse(
  readFileSync(process.argv[2] ?? "pg-pilot.json", "utf8"),
);
assert.equal(trials.length, 36);
assert.equal(dbCalls, 15504);
console.log(env, dbCalls);
function sorted(a) {
  return a.toSorted((x, y) => x - y);
}
function median(a) {
  const s = sorted(a);
  return (s[a.length / 2 - 1] + s[a.length / 2]) / 2;
}
for (const mode of [
  "rest8",
  "rpc8",
  "restHttp",
  "rpcHttp",
  "restFull",
  "rpcFull",
]) {
  const cells = trials.filter((t) => t.mode === mode);
  assert.deepEqual(
    cells.map((t) => t.round),
    [0, 1, 2, 3, 4, 5],
  );
  for (const t of cells) {
    assert.equal(t.requests, mode.endsWith("8") ? 512 : 64);
    assert.equal(t.calls, mode.endsWith("Full") ? 64 : 512);
    assert.equal(t.us.length, 64);
    assert(t.us.every((n) => n > 0) && t.ms > 0 && t.dbCallMs > 0);
  }
  const medians = cells.map((t) => median(t.us) / 1000);
  const metric = (f) => median(cells.map(f));
  const percentile = (p) =>
    metric((t) => sorted(t.us)[Math.ceil(64 * p) - 1] / 1000);
  console.log(
    mode,
    "p50 p95 p99 reads/s summed call ms/group RSS MiB CPU ms",
    ...[
      median(medians),
      percentile(0.95),
      percentile(0.99),
      metric((t) => 512000 / t.ms),
      metric((t) => t.dbCallMs / 64),
      metric((t) => t.rss / 1048576),
      metric((t) => t.cpuMs),
    ].map((n) => n.toFixed(3)),
  );
  console.log("round medians", ...medians.map((n) => n.toFixed(3)));
}
