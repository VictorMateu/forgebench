import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateRuns } from "../experiments/exp-001/results.mjs";
import { validateMetrics, validateStress } from "../experiments/exp-002/results.mjs";

const read = path => readFileSync(new URL("./reports/" + path, import.meta.url), "utf8");
const load = (directory, file = "trials.json") => JSON.parse(read(directory + "/" + file));
const revision = "8e39c8c085835c037f1ffef18de37f45151bb1df";
const pilotOrder = [["typescript", "rust"], ["rust", "typescript"], ["typescript", "rust"]];

test("HTTP WSL2 session matches the resumed runs and checksum inventory", () => {
  const directory = "exp-001/linux-wsl2-8e39c8c";
  const session = load(directory, "session.json");
  const manifest = load(directory, "segment-manifest.json");
  const { sessionId, gitCommit, trials } = load(directory);
  assert.equal(sessionId, session.sessionId);
  assert.equal(sessionId, manifest.originalSession);
  assert.equal(gitCommit, revision);
  assert.equal(session.gitCommit, revision);
  assert.equal(session.mode, "benchmark");
  assert.equal(validateRuns(session, trials), 180);
  assert.equal(trials.length, 180);
  const ids = new Set();
  const resumed = [];
  for (const { runId, segment, backend, workload, errors } of trials) {
    assert.deepEqual(errors, []);
    assert(!ids.has(runId), "Duplicate run ID");
    ids.add(runId);
    assert(!manifest.interruptedDirectories.includes(runId));
    if (segment === 2) {
      const key = [workload.name, workload.connections, workload.repetition, backend].join("/");
      resumed.push({ key, runId });
    } else assert.equal(segment, 1);
  }
  assert.equal(trials.length - resumed.length, manifest.originalIncludedTrials);
  assert.deepEqual(resumed, manifest.resumedRuns);
  for (const line of read(directory + "/raw-http.sha256").trimEnd().split(/\r?\n/)) {
    const match = /^[a-f0-9]{64} \*([a-f0-9-]{36})\/raw-http\.json\.gz$/.exec(line);
    assert(match && ids.delete(match[1]), "Invalid, duplicate or unexpected checksum entry");
  }
  assert.equal(ids.size, 0, "Missing checksum entries");
});

for (const [directory, dimension, field, levels] of [
  ["local-affinity-8e39c8c", "concurrency", "vus", [10, 100]],
  ["fixed-rate-8e39c8c", "rates", "targetRate", [1000, 2000]],
]) {
  test("HTTP " + directory + " agrees with embedded k6 summaries", () => {
    const { session, trials } = load("exp-001/" + directory);
    assert.equal(session.sourceCommit, revision);
    const workloads = ["health", "collection", "write"];
    assert.deepEqual(session.grid, {
      workloads, [dimension]: levels, repetitions: 3, warmupSeconds: 5, measurementSeconds: 15,
    });
    const seen = new Set();
    for (const trial of trials) {
      const { backend, workload, repetition, measurement, warmup } = trial;
      assert(["typescript", "rust"].includes(backend) && workloads.includes(workload));
      assert(levels.includes(trial[field]) && [1, 2, 3].includes(repetition));
      const key = [backend, workload, trial[field], repetition].join("/");
      assert(!seen.has(key), key);
      seen.add(key);
      for (const { metrics } of [warmup, measurement]) {
        assert.equal(metrics.http_req_failed.values.rate, 0, key);
        assert.equal(metrics.dropped_iterations?.values.count ?? 0, 0, key);
      }
      const duration = measurement.metrics.http_req_duration.values;
      const requests = measurement.metrics.http_reqs.values;
      assert(Number.isSafeInteger(trial.requests) && trial.requests > 0);
      assert.equal(trial.requests, requests.count, key);
      assert.equal(trial.requests, duration.count, key);
      assert([trial.measurementMs, trial.requestsPerSecond].every(value => Number.isFinite(value) && value > 0));
      assert.equal(trial.measurementMs, measurement.state.testRunDurationMs, key);
      assert.equal(trial.requestsPerSecond, requests.rate, key);
      const { p50Ms, p95Ms, p99Ms } = trial;
      assert([p50Ms, p95Ms, p99Ms].every(Number.isFinite));
      assert(0 <= p50Ms && p50Ms <= p95Ms && p95Ms <= p99Ms);
      assert.deepEqual([p50Ms, p95Ms, p99Ms], [duration["p(50)"], duration["p(95)"], duration["p(99)"]], key);
      const [start, end] = trial.cpuSamplingEndpoints;
      assert(Number.isFinite(trial.cpuSeconds) && trial.cpuSeconds >= 0);
      assert.equal(trial.cpuSeconds, (end.cpuTicks - start.cpuTicks) / trial.cpuTicksPerSecond, key);
      assert.equal(trial.cpuSecondsPerThousandRequests, trial.cpuSeconds * 1000 / trial.requests, key);
    }
    assert.equal(seen.size, 36);
  });
}

test("PostgreSQL pilot covers both clients in alternating order", () => {
  const { trials } = load("exp-002/local-pilot");
  let index = 0;
  for (const [round, order] of pilotOrder.entries()) {
    for (const workload of ["lookup", "page"]) {
      for (const workers of [1, 8]) {
        for (const backend of order) {
          const trial = trials[index++];
          assert.equal(trial.backend, backend);
          assert.equal(trial.repetition, round + 1);
          assert(!Object.hasOwn(trial, "error"));
          validateMetrics(trial, { workers, workload }, 1000);
          assert.notEqual(trial.cpuSeconds, null);
        }
      }
    }
  }
  assert.equal(trials.length, index);
});

test("PostgreSQL stress archive contains all successful trials", () => {
  const { config, trials } = load("exp-002/local-stress");
  validateStress(config, trials);
  assert(trials.every(trial => !Object.hasOwn(trial, "error")));
});

test("WebSocket pilot preserves TLS settings, trial order and sample counts", () => {
  const { tls, trials } = load("exp-003/local-tls13");
  assert.deepEqual(tls, {
    version: "TLSv1.3", cipher: "TLS_AES_256_GCM_SHA384", certificate: "ECDSA P-256",
  });
  const order = pilotOrder.flat();
  assert.equal(trials.length, order.length);
  for (const [index, backend] of order.entries()) {
    const trial = trials[index];
    assert.equal(trial.backend, backend);
    assert.equal(trial.repetition, Math.floor(index / 2) + 1);
    assert(!Object.hasOwn(trial, "error"));
    for (const [name, expected] of Object.entries({ live: 150, replay: 30, snapshot: 5 })) {
      const { count, p50Ms, p95Ms, p99Ms } = trial[name];
      assert.equal(count, expected);
      assert([p50Ms, p95Ms, p99Ms].every(Number.isFinite));
      assert(0 < p50Ms && p50Ms <= p95Ms && p95Ms <= p99Ms);
      if (name === "snapshot") assert.equal(p95Ms, p99Ms);
    }
  }
});
