import { clientTrial } from "./results.mjs";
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
        const label = { repetition, workload, workers, backend };
        let result;
        try {
          result = run(backend, ["bench", workload, workers, 1000]);
        } catch (error) {
          result = { error };
        }
        const trial = clientTrial(result, label, 1000);
        trials.push(trial);
        writeResults();
        if (trial.error) throw new Error("Pilot trial failed: " + JSON.stringify(trial));
        console.log(backend, workload, workers, repetition, "completed");
      }
    }
  }
}
