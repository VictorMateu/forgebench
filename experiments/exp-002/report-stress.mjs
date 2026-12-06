import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const [file] = process.argv.slice(2);
if (!file) throw new Error("Usage: node report-stress.mjs <trials.json>");

const { config, environment, finishedAt, trials } = JSON.parse(readFileSync(file, "utf8"));
assert(finishedAt, "Stress series is incomplete");
const workloads = config.workloads;
const workers = config.levels.filter(({ phase }) => phase === "ramp").map(({ workers }) => workers);
const backends = ["typescript", "rust"];
assert.equal(trials.length, config.repetitions * workloads.length * config.levels.length * backends.length);
const keys = trials.map((t) => [t.repetition, t.workload, t.backend, t.phase, t.workers].join("/"));
assert.equal(new Set(keys).size, trials.length);
const failures = trials.filter((trial) => trial.error);
const completed = trials.filter((trial) => !trial.error);
const metric = (trial) => ({
  qps: trial.requests * 1000 / trial.elapsedMs,
  p95: trial.p95Ms,
  p99: trial.p99Ms,
  clientCpu: trial.cpuSeconds * 1000 / trial.requests,
  databaseCpu: trial.postgresCpuSeconds * 1000 / (trial.requests + trial.workers * config.warmupPerWorker),
});
function stats(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length === 0 ? null : {
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    min: sorted[0],
    max: sorted.at(-1),
  };
}
const fmt = (n) => Number(n.toPrecision(4)).toLocaleString("en-US", { maximumFractionDigits: 4 });
const range = (s) => s ? fmt(s.median) + " [" + fmt(s.min) + ", " + fmt(s.max) + "]" : "—";

const cells = [];
for (const workload of workloads) for (const count of workers) for (const backend of backends) {
  const matching = completed.filter((t) => t.workload === workload && t.workers === count && t.backend === backend && t.phase === "ramp");
  const values = matching.map(metric);
  cells.push({
    workload, workers: count, backend, accepted: matching.length,
    metrics: Object.fromEntries(["qps","p95","p99","clientCpu","databaseCpu"].map((key) => [key, stats(values.map((value) => value[key]))])),
  });
}
const recovery = [];
for (const workload of workloads) for (const backend of backends) {
  const pairs = completed.filter((t) => t.workload === workload && t.backend === backend && t.phase === "recovery")
    .flatMap((t) => {
      const baseline = completed.find((base) => base.workload === workload && base.backend === backend && base.repetition === t.repetition && base.phase === "ramp" && base.workers === t.workers);
      return baseline ? [[baseline, t]] : [];
    });
  recovery.push({
    workload, backend, accepted: pairs.length,
    p95Ratio: stats(pairs.map(([base, after]) => after.p95Ms / base.p95Ms)),
    throughputRatio: stats(pairs.map(([base, after]) => metric(after).qps / metric(base).qps)),
  });
}

const requests = completed.reduce((sum, next) => sum + next.requests, 0);
const rows = completed.reduce((sum, next) => sum + next.rows, 0);
const text = [
  "# EXP-002 local PostgreSQL stress test", "",
  "The [stress protocol](../../../../experiments/exp-002/stress.md) checks whether adding workers beyond the pool limit yields little extra throughput and increases tail latency, and whether performance recovers when the workload returns to eight workers.", "",
  "- " + completed.length + "/" + trials.length + " successful trials; " + requests.toLocaleString("en-US") + " measured queries and " + rows.toLocaleString("en-US") + " returned rows. The seed and privilege checks and all 19 shared cases per client ran before the stress series.",
  "- " + environment.postgres + ", " + environment.node + ", " + environment.rust + ", Docker " + environment.dockerServer + " on " + environment.linuxRelease + ".",
  "- Database CPUs " + environment.database.cpus + "; client CPUs " + environment.client.cpus + ". The PostgreSQL and client image config IDs are listed in [trial data](trials.json). Tool versions and locked dependencies match the [pilot](../local-pilot/README.md).",
  "- Fixed pool cap of " + config.pool + "; three repetitions with " + config.warmupPerWorker + " warmup and " + config.operationsPerWorker.toLocaleString("en-US") + " measured queries per worker.",
  "", "## Pressure ramp", "",
  "Values are medians with observed minima and maxima in brackets. CPU columns use seconds per 1,000 queries. Client CPU covers measured queries. Database CPU covers startup, warmup, and measurement and is normalized by warmup plus measured queries.",
  "", "| Workload | Workers | Client | Successful trials | Queries/s | p95 ms | p99 ms | Client CPU | PostgreSQL CPU |",
  "| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
];
for (const c of cells) {
  const values = [c.workload, c.workers, c.backend, c.accepted, ...Object.values(c.metrics).map(range)];
  text.push("| " + values.join(" | ") + " |");
}
text.push("", "## Recovery at eight workers", "",
  "Ratios compare each recovery trial against the eight-worker entry in the same workload, backend, and repetition. Values above 1 increase the named metric.",
  "", "| Workload | Client | Pairs | Throughput ratio | p95 ratio |", "| --- | --- | ---: | ---: | ---: |");
for (const c of recovery) {
  text.push("| " + [c.workload, c.backend, c.accepted, range(c.throughputRatio), range(c.p95Ratio)].join(" | ") + " |");
}
if (failures.length) {
  text.push("", "## Failed trials", "");
  for (const t of failures) text.push("- " + [t.repetition, t.workload, t.backend, t.phase, t.workers, t.error].join(" / "));
}
text.push("", "Each stage started a fresh client process and pool. Recovery therefore describes observed low-load capacity after pressure, with the same PostgreSQL instance and a new pool.",
  "", "## Observations", "");
const poolLevel = cells.filter((cell) => cell.workers === config.pool);
const topLevel = Math.max(...workers);
for (const baseline of poolLevel) {
  const ramp = cells.find((cell) => cell.workers === topLevel && cell.backend === baseline.backend && cell.workload === baseline.workload);
  if (!baseline.metrics.qps || !ramp?.metrics.qps) continue;
  const throughput = 100 * (ramp.metrics.qps.median / baseline.metrics.qps.median - 1);
  const tail = ramp.metrics.p99.median / baseline.metrics.p99.median;
  text.push("- " + baseline.workload + " / " + baseline.backend + ", " + config.pool + " to " + topLevel +
    " workers: median throughput changed by " + throughput.toFixed(1) + "% and median p99 reached " +
    tail.toFixed(2) + " times its value at pool capacity.");
}
text.push("", "The ranges retain the slower repetitions. A wide range shows instability in this setup and cannot identify its cause without additional instrumentation.",
  "", "This closed-loop stress test measures latency while workers wait for the bounded client pool. The shared PC and database constrain the observed results. The cgroup CPU window includes database background tasks and is wider than the timed client window. Use a fixed arrival rate to investigate overload or compare CPU at matched throughput.", "");

process.stdout.write(text.join("\n"));
