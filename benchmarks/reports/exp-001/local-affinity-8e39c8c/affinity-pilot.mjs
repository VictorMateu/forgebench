import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, release } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { backends, launch, startBackend, verifyBackend } from "/experiment/experiments/exp-001/processes.mjs";
import { resourceProvider } from "/experiment/experiments/exp-001/resources.mjs";

const [serverMask, driverMask, mode] = process.argv.slice(2);
assert(mode === undefined || mode === "fixed-rate");
const fixedRate = mode === "fixed-rate";
const affinity = (status) => /^Cpus_allowed_list:\s*(\S+)$/m.exec(status)?.[1];
assert.equal(affinity(await readFile("/proc/self/status", "utf8")), serverMask);
const pinned = execFileSync("taskset", ["-c", driverMask, "cat", "/proc/self/status"], { encoding: "utf8" });
assert.equal(affinity(pinned), driverMask);
const cpuSet = (mask) => {
  const match = /^(\d+)-(\d+)$/.exec(mask);
  assert(match, "Each pilot mask must be a contiguous CPU range");
  return Array.from({ length: Number(match[2]) - Number(match[1]) + 1 }, (_, index) => Number(match[1]) + index);
};
assert(cpuSet(serverMask).every(cpu => !cpuSet(driverMask).includes(cpu)));
const { ticks } = resourceProvider();
const workloads = ["health", "collection", "write"];
const loadLevels = fixedRate ? [1000, 2000] : [10, 100];
const repetitions = 3;
const output = "/evidence";
const available = availableParallelism();
const session = {
  sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  startedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    rust: execFileSync("rustc", ["--version"], { cwd: "/experiment/backends/rust", encoding: "utf8" }).trim(),
    k6: execFileSync("k6", ["version"], { encoding: "utf8" }).trim(),
    linuxRelease: release(),
    cpu: cpus()[0]?.model,
    cpuTopology: execFileSync("lscpu", ["-p=CPU,CORE"], { encoding: "utf8" }).trim(),
    containerMemoryBytes: (await readFile("/sys/fs/cgroup/memory.max", "utf8")).trim(),
    availableLogicalCpus: cpus().length,
    visibleServerParallelism: available,
    serverMask, driverMask,
  },
  grid: { workloads, ...(fixedRate ? { rates: loadLevels } : { concurrency: loadLevels }), repetitions, warmupSeconds: 5, measurementSeconds: 15 },
};
assert.equal(session.sourceCommit, "8e39c8c085835c037f1ffef18de37f45151bb1df");
await mkdir(output);
const writeJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + "\n");
await writeJson(join(output, "session.json"), session);
for (const backend of backends) await verifyBackend(backend);

async function snapshot(pid, match) {
  const observedAtMs = Date.now();
  const raw = await readFile("/proc/" + pid + "/stat", "utf8");
  const fields = raw.slice(raw.lastIndexOf(")") + 2).trim().split(/\s+/);
  return { phase: match[1], emittedAtMs: Number(match[2]), observedAtMs,
    cpuTicks: Number(fields[11]) + Number(fields[12]) };
}

async function load(service, workload, level, directory, seconds, phase) {
  const summaryName = phase + ".json";
  const closedLoopScript = phase === "measurement" ? "/window-k6.js" : "/experiment/experiments/exp-001/load.k6.js";
  const script = fixedRate ? "/fixed-rate-k6.js" : closedLoopScript;
  const config = {
    ...process.env, EXP_BASE_URL: service.base, EXP_WORKLOAD: workload, EXP_VUS: fixedRate ? "" : String(level), EXP_RATE: fixedRate ? String(level) : "",
    EXP_DURATION: seconds + "s", EXP_SUMMARY: summaryName,
  };
  const { child, done } = launch("taskset", ["-c", driverMask, "k6", "run", "--quiet", "--no-usage-report", script], {
    cwd: directory, stdio: ["ignore", "ignore", "pipe"], env: config,
  });
  const snapshots = [];
  createInterface({ input: child.stderr }).on("line", (line) => {
    const match = /FORGEBENCH_WINDOW_(START|END) (\d+)/.exec(line);
    if (match) snapshots.push(snapshot(service.pid, match).catch((error) => ({ error: error.message })));
    else console.error(line);
  });
  await done;
  const summary = JSON.parse(await readFile(join(directory, summaryName), "utf8"));
  assert.equal(summary.metrics.http_req_failed.values.rate, 0);
  if (fixedRate) {
    assert.equal(summary.metrics.dropped_iterations?.values.count ?? 0, 0, "k6 dropped scheduled iterations");
    const requests = summary.metrics.http_reqs.values.count;
    assert(Math.abs(requests - level * seconds) <= level * seconds * 0.001, "Request count differed from target: " + requests);
    assert.equal(summary.metrics.iterations.values.count, requests);
  }
  return { summary, endpoints: await Promise.all(snapshots) };
}

async function measure(backend, workload, level, repetition) {
  const key = [workload, level, repetition, backend].join("-");
  const directory = join(output, key);
  await mkdir(directory);
  console.log("Trial " + key);
  const service = await startBackend(backend);
  try {
    assert.equal(affinity(await readFile("/proc/" + service.pid + "/status", "utf8")), serverMask);
    await load(service, workload, level, directory, session.grid.warmupSeconds, "warmup");
    const { summary, endpoints } = await load(service, workload, level, directory, session.grid.measurementSeconds, "measurement");
    assert.equal(endpoints.length, 2);
    const [start, end] = endpoints;
    assert.equal(start.phase, "START");
    assert.equal(end.phase, "END");
    const lag = endpoints.map(point => point.observedAtMs - point.emittedAtMs);
    assert(lag.every(ms => ms >= 0 && ms <= 25), "CPU observation delayed relative to k6 phase marker");
    const metrics = summary.metrics;
    const value = (metric, field) => metrics[metric]?.values[field] ?? 0;
    for (const counter of ["unexpected_statuses", "transport_failures", "request_timeouts"]) {
      assert.equal(value(counter, "count"), 0);
    }
    const requests = value("http_reqs", "count");
    const timing = summary.state.testRunDurationMs;
    const seconds = (end.cpuTicks - start.cpuTicks) / ticks;
    assert(timing >= 14900 && timing <= 19100);
    assert(Math.abs((end.emittedAtMs - start.emittedAtMs) - timing) <= 100);
    assert(requests > 0 && seconds > 0);
    const result = {
      backend, workload, ...(fixedRate ? { targetRate: level } : { vus: level }), repetition, requests, measurementMs: timing,
      requestsPerSecond: value("http_reqs", "rate"),
      p50Ms: value("http_req_duration", "p(50)"),
      p95Ms: value("http_req_duration", "p(95)"),
      p99Ms: value("http_req_duration", "p(99)"),
      cpuSeconds: seconds, cpuSecondsPerThousandRequests: seconds * 1000 / requests,
      cpuSamplingEndpoints: endpoints, cpuTicksPerSecond: ticks,
    };
    assert(result.p50Ms > 0 && result.p50Ms <= result.p95Ms && result.p95Ms <= result.p99Ms);
    await writeJson(join(directory, "result.json"), result);
  } finally {
    await service.stop();
  }
}

const rejectedAttempts = [];
async function measurePair(order, workload, level, repetition) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      for (const backend of order) await measure(backend, workload, level, repetition);
      return;
    } catch (error) {
      const retryable = /k6 dropped scheduled iterations|Request count differed from target|CPU observation delayed/.test(error.message);
      if (!fixedRate || !retryable) throw error;

      const key = [workload, level, repetition, attempt].join("-");
      const evidence = join(output, "rejected-attempts", key);
      await mkdir(evidence, { recursive: true });
      const invalid = { workload, targetRate: level, repetition, attempt, reason: error.message };
      await writeJson(join(evidence, "reason.json"), invalid);
      rejectedAttempts.push(invalid);
      for (const backend of order) {
        const name = [workload, level, repetition, backend].join("-");
        await rename(join(output, name), join(evidence, name)).catch((failure) => {
          if (failure.code !== "ENOENT") throw failure;
        });
      }
      console.log("Rejected attempt " + key + ": " + error.message);
      if (attempt === 3) throw error;
    }
  }
}

for (let repetition = 1; repetition <= repetitions; repetition++) {
  const order = repetition % 2 === 1 ? backends : [...backends].reverse();
  for (const workload of workloads) for (const level of loadLevels) {
    await measurePair(order, workload, level, repetition);
  }
}
await writeJson(join(output, "session.json"), {
  ...session, ...(fixedRate ? { rejectedAttempts } : {}), finishedAt: new Date().toISOString(),
});
