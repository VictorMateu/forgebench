import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { trials } = JSON.parse(
  readFileSync(process.argv[2] ?? "latency.json", "utf8"),
);
assert.equal(trials.length, 96);
function median(values) {
  const a = values.toSorted((a, b) => a - b);
  return (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
}
function stats(values) {
  const a = values.toSorted((a, b) => a - b);
  return [
    median(a),
    a[Math.ceil(0.95 * a.length) - 1],
    a[Math.ceil(0.99 * a.length) - 1],
    a.at(-1),
  ].map((n) => (n / 1000).toFixed(3));
}
for (const delay of [1, 10, 50, 100]) {
  const group = trials.filter((t) => t.delay === delay);
  const waits = group.flatMap((t) => t.waits);
  assert(waits.every((x) => Number.isSafeInteger(x) && x >= delay * 1000 - 1));
  console.log(
    "Target / min / median / p95 / p99 / max wait (ms)",
    delay,
    Math.min(...waits) / 1000,
    ...stats(waits),
  );
  console.log("Mode / group p50 / p95 / p99 / max / four round medians (ms)");
  for (const mode of ["rest8", "rpc8", "bulk", "batch", "rest4", "rpc4"]) {
    const cells = group.filter((t) => t.mode === mode);
    assert.deepEqual(
      cells.map((t) => t.round),
      [0, 1, 2, 3],
    );
    for (const cell of cells) {
      assert.equal(cell.us.length, 16);
      assert.equal(
        cell.waits.length,
        ["bulk", "batch"].includes(mode) ? 16 : 128,
      );
      assert(
        cell.us.every(
          (x) =>
            Number.isSafeInteger(x) &&
            x >= delay * 1000 * (mode.endsWith("4") ? 2 : 1) - 2,
        ),
      );
    }
    console.log(
      mode,
      ...stats(cells.flatMap((t) => t.us)),
      ...cells.map((t) => (median(t.us) / 1000).toFixed(3)),
    );
  }
}
