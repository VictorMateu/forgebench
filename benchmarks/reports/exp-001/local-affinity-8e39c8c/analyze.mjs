import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [directory, output] = process.argv.slice(2);
const read = async (path) => JSON.parse(await readFile(path, "utf8"));
const session = await read(join(directory, "session.json"));
assert(session.finishedAt);
assert.equal(session.sourceCommit, "8e39c8c085835c037f1ffef18de37f45151bb1df");
assert.equal(session.environment.serverMask, "0-7");
assert.equal(session.environment.driverMask, "8-15");
const { workloads, concurrency, rates, repetitions } = session.grid;
const fixedRate = rates !== undefined;
const loadLevels = fixedRate ? rates : concurrency;
assert.deepEqual(workloads, ["health", "collection", "write"]);
assert.deepEqual(loadLevels, fixedRate ? [1000, 2000] : [10, 100]);
assert.equal(repetitions, 3);

const log = await readFile(join(directory, "execution.log"), "utf8");
assert.deepEqual([...log.matchAll(/pass (\d+)/g)].map((match) => Number(match[1])), [9, 9]);
assert.deepEqual([...log.matchAll(/fail (\d+)/g)].map((match) => Number(match[1])), [0, 0]);

const trials = new Map();
for (const entry of await readdir(directory, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "rejected-attempts") continue;
  const path = join(directory, entry.name);
  const result = await read(join(path, "result.json"));
  const warmup = await read(join(path, "warmup.json"));
  const measurement = await read(join(path, "measurement.json"));
  const key = [result.workload, result.targetRate ?? result.vus, result.repetition, result.backend].join("-");
  assert.equal(key, entry.name);
  assert(!trials.has(key));
  assert.equal(measurement.metrics.http_reqs.values.count, result.requests);
  assert.equal(measurement.metrics.http_reqs.values.rate, result.requestsPerSecond);
  assert.equal(warmup.metrics.http_req_failed.values.rate, 0);
  assert.equal(measurement.metrics.http_req_failed.values.rate, 0);
  if (fixedRate) {
    for (const [summary, seconds] of [[warmup, session.grid.warmupSeconds], [measurement, session.grid.measurementSeconds]]) {
      const httpCount = summary.metrics.http_reqs.values.count;
      assert.equal(summary.metrics.dropped_iterations?.values.count ?? 0, 0);
      assert(Math.abs(httpCount - result.targetRate * seconds) <= result.targetRate * seconds * 0.001);
      assert.equal(summary.metrics.iterations.values.count, httpCount);
    }
  }
  assert.equal(result.cpuSecondsPerThousandRequests, result.cpuSeconds * 1000 / result.requests);
  trials.set(key, { ...result, warmup, measurement });
}

const fmt = (value) => Number(value.toPrecision(4)).toString();
function stats(input) {
  const values = [...input].sort((a, b) => a - b);
  assert.equal(values.length, repetitions);
  assert(values.every(value => Number.isFinite(value) && value > 0));
  return { median: values[1], min: values[0], max: values[2] };
}

const comparison = [];
for (const workload of workloads) {
  for (const level of loadLevels) {
    const pairs = [];
    for (let repetition = 1; repetition <= repetitions; repetition++) {
      const pair = ["typescript", "rust"].map((backend) => trials.get([workload, level, repetition, backend].join("-")));
      assert(pair.every(Boolean));
      if (fixedRate) assert(Math.abs(pair[0].requests - pair[1].requests) <= level * session.grid.measurementSeconds * 0.001);
      pairs.push(pair);
    }
    const names = ["requestsPerSecond", "p50Ms", "p95Ms", "p99Ms", "cpuSecondsPerThousandRequests"];
    const metrics = Object.fromEntries(names.map((metric) => [metric, {
      typescript: stats(pairs.map(([ts]) => ts[metric])),
      rust: stats(pairs.map(([, rust]) => rust[metric])),
      ratioRustToTypeScript: stats(pairs.map(([ts, rust]) => rust[metric] / ts[metric])),
    }]));
    comparison.push({ workload, ...(fixedRate ? { targetRate: level } : { vus: level }), metrics });
  }
}
assert.equal(trials.size, workloads.length * loadLevels.length * repetitions * 2);
const requests = [...trials.values()].reduce((total, trial) => total + trial.requests, 0);
const lag = [...trials.values()].flatMap((trial) => trial.cpuSamplingEndpoints.map((point) => point.observedAtMs - point.emittedAtMs));

const header = fixedRate ? [
  "# EXP-001 fixed-rate CPU pilot", "",
  "This follow-up compares backend CPU cost at matched offered and completed HTTP rates.", "",
  "- Source commit: " + session.sourceCommit,
  "- Linux guest: " + session.environment.linuxRelease + " on " + session.environment.cpu,
  "- Guest CPU affinity: backend " + session.environment.serverMask + "; k6 " + session.environment.driverMask + ".",
  "- Both backends passed all nine shared conformance cases. All " + trials.size + " trials completed without unexpected HTTP statuses, transport errors, timeouts, or dropped iterations across " + requests.toLocaleString("en-US") + " measured requests.",
  "- Maximum phase-marker delivery delay before starting the CPU snapshot: " + Math.max(...lag) + " ms.",
  "",
  "Each trial started a fresh backend. k6 scheduled the same arrival rate for each backend for five seconds of warmup and 15 seconds of measurement. Backend order alternated by repetition. Each pair differed by at most 0.1% of its target count and the process CPU counters were sampled around the measurement window.",
  "",
  "| Workload | Target req/s | TS / Rust req/s | Rust/TS req/s | TS / Rust p95 ms | Rust/TS p95 | TS / Rust CPU s per 1,000 requests | Rust/TS CPU |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
] : [
  "# EXP-001 local CPU affinity pilot", "",
  "The pilot checked whether the earlier throughput and latency pattern held when k6 and the backend ran on disjoint guest CPU sets. It also measured backend CPU time per 1,000 requests around the HTTP window.", "",
  "- Source commit: " + session.sourceCommit,
  "- Linux guest: " + session.environment.linuxRelease + " on " + session.environment.cpu,
  "- Guest CPU affinity: backend " + session.environment.serverMask + "; k6 " + session.environment.driverMask + ".",
  "- Both backends passed the nine shared HTTP conformance cases. All " + trials.size + " trials completed with zero unexpected responses or transport errors across " + requests.toLocaleString("en-US") + " measured requests.",
  "- Maximum measured delay between k6 emitting a phase marker and the sampler beginning a CPU snapshot: " + Math.max(...lag) + " ms.",
  "",
  "Every trial used a fresh backend, five seconds of warmup, and 15 seconds of HTTP load. Each workload and concurrency combination had three matched pairs, alternating backend order by repetition. The k6 summaries and Linux process CPU counters are retained per trial. k6 did not stream individual HTTP points to disk in this pilot.",
  "",
  "| Workload | VUs | TS / Rust req/s | Rust/TS req/s | TS / Rust p95 ms | Rust/TS p95 | TS / Rust CPU s per 1,000 requests | Rust/TS CPU |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
];
const each = ({ typescript, rust }) => fmt(typescript.median) + " / " + fmt(rust.median);
const ratio = ({ ratioRustToTypeScript: { median, min, max } }) => fmt(median) + " [" + fmt(min) + ", " + fmt(max) + "]";
for (const { workload, vus, targetRate, metrics } of comparison) {
  const { requestsPerSecond, p95Ms, cpuSecondsPerThousandRequests } = metrics;
  header.push("| " + [workload, targetRate ?? vus, each(requestsPerSecond), ratio(requestsPerSecond), each(p95Ms),
    ratio(p95Ms), each(cpuSecondsPerThousandRequests), ratio(cpuSecondsPerThousandRequests)].join(" | ") + " |");
}
header.push("", "Ratios are medians of the matched ratios. Brackets give the observed minimum and maximum across the three repetitions. The p95 and other latency measures are client-observed and recorded per trial.", "",
  fixedRate ? "Both CPU sets share the WSL2 host, memory subsystem, kernel, and loopback interface. k6 used summary output only. These observations apply to the selected rates and do not estimate either stack's maximum capacity." : "Guest CPU affinity separates where the processes may run. Both groups still share the WSL2 host, memory subsystem, kernel, and loopback interface. Affinity and k6 output changed together relative to the original series, so the pilot measures the behavior of this configuration as a whole.",
  "",
  "See [trial data](trials.json) for exact metrics and k6 summaries, including p50 and p99, and [reproduction instructions](reproduce.md) for the pilot configuration.", "");
await writeFile(join(output, "report.md"), header.join("\n"));
await writeFile(join(output, "trials.json"), JSON.stringify({ session, requests, comparison, trials: [...trials.values()] }, null, 2) + "\n");
console.log(JSON.stringify({ complete: trials.size, requests, maxMarkerLagMs: Math.max(...lag), comparison }));
