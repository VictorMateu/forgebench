import assert from "node:assert/strict";
import { backends } from "./processes.mjs";

export function validMeasurement(metrics, mode) {
  const { requests, requestsPerSecond, errorRate, p50Ms, p95Ms, p99Ms } = metrics;
  return Number.isSafeInteger(requests) && requests > 0 && (mode !== "smoke" || requests === 8) &&
    Number.isFinite(requestsPerSecond) && requestsPerSecond > 0 && errorRate === 0 &&
    [p50Ms, p95Ms, p99Ms].every(Number.isFinite) && 0 <= p50Ms && p50Ms <= p95Ms && p95Ms <= p99Ms &&
    metrics.unexpectedStatuses === 0 && metrics.transportFailures === 0 && metrics.timeouts === 0;
}

export function validateRuns(session, runs) {
  const { workloads, connections, repetitions } = session.grid;
  assert(["smoke", "benchmark"].includes(session.mode));
  assert(Number.isSafeInteger(repetitions) && repetitions > 0);
  assert(Array.isArray(workloads) && workloads.length && workloads.every(name => typeof name === "string" && name));
  assert(Array.isArray(connections) && connections.length && connections.every(count => Number.isSafeInteger(count) && count > 0));
  assert.equal(new Set(workloads).size, workloads.length);
  assert.equal(new Set(connections).size, connections.length);
  const seen = new Set();
  for (const run of runs) {
    const { name, connections: count, repetition } = run.workload;
    assert(backends.includes(run.backend) && workloads.includes(name) && connections.includes(count), "Unexpected run");
    assert(Number.isInteger(repetition) && repetition >= 1 && repetition <= repetitions);
    const key = JSON.stringify([run.backend, name, count, repetition]);
    assert(!seen.has(key), "Duplicate run");
    seen.add(key);
    assert(Array.isArray(run.errors) && run.errors.every(error => typeof error === "string" && error.trim()));
    if (!run.errors.length) assert(validMeasurement(run.aggregated, session.mode), "Invalid HTTP measurement");
  }
  return workloads.length * connections.length * repetitions * backends.length;
}
