import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release } from "node:os";
import { join } from "node:path";
import { backends, run } from "./clients.mjs";

const [output] = process.argv.slice(2);
if (!output) throw new Error("Usage: node pilot.mjs <new-evidence-directory>");
mkdirSync(output);

const trials = [];
const writeResults = () => writeFileSync(join(output, "trials.json"), JSON.stringify({
  environment: { node: process.version, linuxRelease: release(), cpu: cpus()[0]?.model, clientLogicalCpus: availableParallelism() },
  trials,
}, null, 2) + "\n");

for (let repetition = 1; repetition <= 3; repetition++) {
  const order = repetition % 2 === 1 ? backends : [...backends].reverse();
  for (const workload of ["lookup", "page"]) {
    for (const workers of [1, 8]) {
      for (const backend of order) {
        const result = run(backend, ["bench", workload, workers, 1000]);
        const label = { repetition, workload, workers, backend };
        if (result.status !== 0) {
          trials.push({ ...label, error: result.stderr.trim() || "Client exited " + result.status });
          writeResults();
          throw new Error("Pilot trial failed: " + JSON.stringify(label));
        }
        const metrics = JSON.parse(result.stdout);
        trials.push({ ...metrics, ...label });
        writeResults();
        assert.equal(metrics.workload, workload);
        assert.equal(metrics.workers, workers);
        assert.equal(metrics.requests, workers * 1000);
        assert.equal(metrics.rows, metrics.requests * (workload === "lookup" ? 1 : 10));
        assert(metrics.elapsedMs > 0 && metrics.p50Ms > 0 && metrics.p50Ms <= metrics.p95Ms && metrics.p95Ms <= metrics.p99Ms);
        assert(metrics.cpuSeconds === null || metrics.cpuSeconds >= 0);
        console.log(backend, workload, workers, repetition, "completed");
      }
    }
  }
}
