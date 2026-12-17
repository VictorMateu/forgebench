import assert from "node:assert/strict";
import { backends } from "./clients.mjs";

export const stressConfig = {
  pool: 16,
  repetitions: 3,
  operationsPerWorker: 3000,
  warmupPerWorker: 100,
  levels: [
    { phase: "ramp", workers: 8 },
    { phase: "ramp", workers: 16 },
    { phase: "ramp", workers: 32 },
    { phase: "ramp", workers: 64 },
    { phase: "recovery", workers: 8 },
  ],
  workloads: ["lookup", "page"],
};

export function validateMetrics(metrics, label, count) {
  assert.equal(metrics.workload, label.workload);
  assert.equal(metrics.workers, label.workers);
  assert.equal(metrics.requests, label.workers * count);
  assert.equal(metrics.rows, metrics.requests * (label.workload === "lookup" ? 1 : 10));
  const { elapsedMs, p50Ms, p95Ms, p99Ms } = metrics;
  assert([elapsedMs, p50Ms, p95Ms, p99Ms].every(Number.isFinite));
  assert(0 < p50Ms && p50Ms <= p95Ms && p95Ms <= p99Ms && p99Ms <= elapsedMs);
  if (label.phase) assert(elapsedMs <= label.commandMs);
  if (!label.phase && metrics.cpuSeconds === null) return;
  assert(Number.isFinite(metrics.cpuSeconds) && metrics.cpuSeconds >= 0);
}

export function clientTrial(result, label, count) {
  if (result.error || result.status !== 0) {
    const timeout = result.status === 124 || result.error?.code === "ETIMEDOUT";
    return { ...label, error: timeout ? "command timeout" : "client failed" };
  }
  try {
    const metrics = JSON.parse(result.stdout);
    validateMetrics(metrics, label, count);
    const { requests, rows, elapsedMs, p50Ms, p95Ms, p99Ms, cpuSeconds } = metrics;
    return { ...label, requests, rows, elapsedMs, p50Ms, p95Ms, p99Ms, cpuSeconds };
  } catch {
    return { ...label, error: "invalid or incomplete client result" };
  }
}

export function validateStress(config, trials) {
  assert.deepEqual(config, stressConfig, "Unexpected stress protocol");
  const key = ({ repetition, workload, backend, phase, workers }) =>
    JSON.stringify([repetition, workload, backend, phase, workers]);
  const remaining = new Set();
  for (let repetition = 1; repetition <= config.repetitions; repetition++) {
    for (const workload of config.workloads) {
      for (const backend of backends) {
        for (const level of config.levels) remaining.add(key({ repetition, workload, backend, ...level }));
      }
    }
  }
  for (const trial of trials) {
    assert(remaining.delete(key(trial)), "Unexpected or duplicate stress trial");
    assert(Number.isFinite(trial.commandMs) && trial.commandMs > 0);
    assert(Number.isFinite(trial.postgresCpuSeconds) && trial.postgresCpuSeconds >= 0);
    if (Object.hasOwn(trial, "error")) {
      assert(typeof trial.error === "string" && trial.error.trim());
    } else validateMetrics(trial, trial, config.operationsPerWorker);
  }
  assert.equal(remaining.size, 0, "Missing stress trials");
}
