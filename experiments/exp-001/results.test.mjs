import assert from "node:assert/strict";
import { test } from "node:test";
import { validateRuns, validMeasurement } from "./results.mjs";

const session = { mode: "smoke", grid: { workloads: ["health"], connections: [2], repetitions: 1 } };
const aggregated = {
  requests: 8, requestsPerSecond: 100, p50Ms: 1, p95Ms: 2, p99Ms: 3,
  errorRate: 0, unexpectedStatuses: 0, transportFailures: 0, timeouts: 0,
};
const run = { backend: "rust", workload: { name: "health", connections: 2, repetition: 1 }, errors: [], aggregated };

test("HTTP grid counts missing runs but rejects duplicate or unexpected runs", () => {
  assert.equal(validateRuns(session, [run]), 2);
  assert.equal(validateRuns(session, [run, { ...run, backend: "typescript" }]), 2);
  assert.throws(() => validateRuns(session, [run, run]));
  assert.throws(() => validateRuns(session, [{ ...run, backend: "other" }]));
  assert.throws(() => validateRuns(session, [{ ...run, workload: { ...run.workload, repetition: 2 } }]));
});

test("only explicitly failed runs may omit measurements", () => {
  assert.throws(() => validateRuns(session, [{ ...run, aggregated: {} }]));
  assert.equal(validateRuns(session, [{ ...run, errors: ["failed"], aggregated: {} }]), 2);
  for (const change of [{ requests: 7 }, { p50Ms: -1 }, { p99Ms: 1 }, { p95Ms: NaN }, { timeouts: 1 }]) {
    assert.equal(validMeasurement({ ...aggregated, ...change }, "smoke"), false);
  }
});
