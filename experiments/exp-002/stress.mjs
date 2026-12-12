import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { clientTrial, stressConfig as config } from "./results.mjs";
import { backends } from "./clients.mjs";

const [output, clientContainer, databaseContainer, ...extra] = process.argv.slice(2);
if (!output || !clientContainer || !databaseContainer || extra.length) {
  throw new Error("Usage: node stress.mjs <new-evidence-directory> <client-container> <postgres-container>");
}
if (!process.env.EXP002_DATABASE_URL) throw new Error("EXP002_DATABASE_URL is required");
for (const name of [clientContainer, databaseContainer]) {
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name), "Invalid container name");
}

const executeDocker = (args) => execFileSync("docker", args, { encoding: "utf8", timeout: 15_000 }).trim();
const inspect = (container) => JSON.parse(executeDocker([
  "inspect", "--format", '{"image":{{json .Image}},"cpus":{{json .HostConfig.CpusetCpus}}}', container,
]));
const postgresCpu = () => {
  const stat = executeDocker(["exec", databaseContainer, "cat", "/sys/fs/cgroup/cpu.stat"]);
  const match = /^usage_usec (\d+)$/m.exec(stat);
  assert(match, "PostgreSQL container must expose cgroup v2 CPU usage");
  return Number(match[1]);
};

const engine = executeDocker(["version", "--format", "{{.Server.Version}}"]);

const environment = {
  dockerServer: engine,
  client: inspect(clientContainer),
  database: inspect(databaseContainer),
  postgres: executeDocker(["exec", databaseContainer, "postgres", "--version"]),
  node: executeDocker(["exec", clientContainer, "node", "--version"]),
  rust: executeDocker(["exec", clientContainer, "rustc", "--version"]),
  linuxRelease: executeDocker(["exec", clientContainer, "uname", "-r"]),
};
mkdirSync(output);

const startedAt = new Date().toISOString();
const trials = [];
const writeResults = (finishedAt = null) => writeFileSync(join(output, "trials.json"), JSON.stringify({
  startedAt, finishedAt, environment, config, trials,
}, null, 2) + "\n");

function inClient(backend, args) {
  const commands = {
    typescript: ["node", "/workspace/backends/typescript/exp-002/dist/main.js"],
    rust: ["/tmp/exp002-target/release/forgebench-exp-002-rust"],
  };
  return spawnSync("docker", [
    "exec", "--workdir", "/workspace", "--env", "EXP002_DATABASE_URL", clientContainer,
    "timeout", "--kill-after=3s", "55s", ...commands[backend], ...args.map(String),
  ], { encoding: "utf8", timeout: 65_000, windowsHide: true });
}

function trial(label) {
  const before = postgresCpu();
  const started = performance.now();
  const result = inClient(label.backend, ["bench", label.workload, label.workers, config.operationsPerWorker, config.pool]);
  const commandMs = performance.now() - started;
  const after = postgresCpu();
  const context = { ...label, commandMs, postgresCpuSeconds: (after - before) / 1e6 };
  assert(context.postgresCpuSeconds >= 0);
  return clientTrial(result, context, config.operationsPerWorker);
}

for (let repetition = 1; repetition <= config.repetitions; repetition++) {
  const order = repetition % 2 === 1 ? backends : [...backends].reverse();
  for (const workload of config.workloads) {
    for (const backend of order) {
      for (const { phase, workers } of config.levels) {
        const observation = trial({ repetition, workload, backend, workers, phase });
        trials.push(observation);
        writeResults();
        console.log(repetition, workload, backend, workers, phase, observation.error ?? "completed");
      }
    }
  }
}

writeResults(new Date().toISOString());
if (trials.some((trial) => trial.error)) process.exitCode = 1;
