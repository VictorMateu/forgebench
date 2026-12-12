import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { clientTrial, validateStress } from "./results.mjs";

const source = new URL("../../benchmarks/reports/exp-002/local-stress/trials.json", import.meta.url);
const { config, trials } = JSON.parse(readFileSync(source, "utf8"));
const [first, ...others] = trials;

test("historical stress matrix and explicitly failed trials are accepted", () => {
  validateStress(config, trials);
  validateStress(config, [{ ...first, error: "command timeout" }, ...others]);
});

test("reject missing, duplicate and unexpected trial identities", () => {
  assert.throws(() => validateStress(config, others));
  assert.throws(() => validateStress(config, [others[0], ...others]));
  for (const change of [{ backend: "unknown" }, { repetition: 4 }, { workers: "8" }, { phase: "other" }]) {
    assert.throws(() => validateStress(config, [{ ...first, ...change }, ...others]));
  }
  assert.throws(() => validateStress({ ...config, repetitions: 2 }, trials));
});

test("reject corrupted metrics even when the matrix is complete", () => {
  for (const change of [
    { rows: 0 }, { requests: -1 }, { p50Ms: null }, { p99Ms: Infinity }, { p95Ms: 0 },
    { p50Ms: first.p99Ms + 1 }, { elapsedMs: first.commandMs + 1 }, { cpuSeconds: -1 },
    { postgresCpuSeconds: NaN }, { error: "" },
  ]) assert.throws(() => validateStress(config, [{ ...first, ...change }, ...others]));
});

test("validate before labeling and never persist arbitrary output", () => {
  const label = { workload: first.workload, workers: first.workers, backend: first.backend, repetition: 1 };
  const trial = change => clientTrial({ status: 0, stdout: JSON.stringify({ ...first, ...change }) }, label, config.operationsPerWorker);
  assert.equal(trial({ cpuSeconds: null }).requests, first.requests);
  assert.equal(trial({ extra: "private" }).extra, undefined);
  for (const change of [{ workload: "page" }, { workers: 1 }, { requests: 1 }, { cpuSeconds: "0" }]) {
    assert.deepEqual(trial(change), { ...label, error: "invalid or incomplete client result" });
  }
  assert.equal(clientTrial({ status: 124 }, label, 1).error, "command timeout");
  assert.equal(clientTrial({ status: 1, stderr: "private" }, label, 1).error, "client failed");
  assert(clientTrial({ status: 0, stdout: "{" }, label, 1).error);
});

test("stress CLI refuses invalid evidence and excludes failures from comparisons", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "exp002-report-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "trials.json");
  const report = fileURLToPath(new URL("./report-stress.mjs", import.meta.url));
  const evidence = JSON.parse(readFileSync(source, "utf8"));
  function generate() {
    writeFileSync(path, JSON.stringify(evidence));
    return spawnSync(process.execPath, [report, path], { encoding: "utf8" });
  }
  evidence.trials[0].backend = "unknown";
  const invalid = generate();
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
  evidence.trials[0] = first;
  const baseline = evidence.trials.find(trial => trial.workers === config.pool);
  baseline.error = "command timeout";
  const partial = generate();
  assert.equal(partial.status, 0, partial.stderr);
  assert.match(partial.stdout, /59\/60 successful trials/);
  assert.match(partial.stdout, /command timeout/);
  assert(!partial.stdout.includes(baseline.workload + " / " + baseline.backend + ", 16 to 64"));
  assert(!partial.stdout.includes("shared cases per client ran"));
  evidence.finishedAt = null;
  assert.equal(generate().status, 1);
});
