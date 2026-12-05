import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import * as os from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { backends, experiment, launch, root, startBackend, verifyBackend } from "./processes.mjs";
import { resourceProvider, resourceSummary, sampleResources } from "./resources.mjs";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const workloadDefinitions = readJson(join(experiment, "workloads.json"));
const { values } = parseArgs({ options: {
  smoke: { type: "boolean" }, connections: { type: "string" }, workload: { type: "string" },
  duration: { type: "string" }, warmup: { type: "string" }, repeat: { type: "string" }, out: { type: "string" },
}});

function positive(value, name, maximum) {
  const number = Number(value);
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(number) || number > maximum) {
    throw new Error(name + " must be a positive integer up to " + maximum);
  }
  return number;
}

const mode = values.smoke ? "smoke" : "benchmark";
const connections = (values.connections ?? (values.smoke ? "2" : "1,10,50,100,250")).split(",")
  .map((count) => positive(count, "connections", values.smoke ? 8 : 250));
const repetitions = positive(values.repeat ?? (values.smoke ? "1" : "3"), "repeat", 50);
const duration = positive(values.duration ?? "15", "duration", 3600);
const warmup = positive(values.warmup ?? "5", "warmup", 3600);
const workloads = values.workload ? values.workload.split(",") : Object.keys(workloadDefinitions);
if (workloads.some((name) => !Object.hasOwn(workloadDefinitions, name))) throw new Error("Unknown workload");
if (new Set(workloads).size !== workloads.length || new Set(connections).size !== connections.length) {
  throw new Error("Run grid entries must be unique");
}
if (values.smoke && (values.duration || values.warmup)) throw new Error("Smoke uses a fixed iteration count");

const baseK6 = process.env.K6_BIN ?? "k6";
const k6 = isAbsolute(baseK6) || !/[\\/]/.test(baseK6) ? baseK6 : resolve(baseK6);
const capture = (file, args, cwd = root) => execFileSync(file, args, { cwd, encoding: "utf8", windowsHide: true }).trim();
const k6Version = capture(k6, ["version"]);
if (!/\bv2\.4\.0\b/.test(k6Version)) throw new Error("Use k6 v2.4.0 for EXP-001");

const gitCommit = capture("git", ["rev-parse", "HEAD"]);
const worktreeDirty = capture("git", ["status", "--porcelain"]) !== "";
if (mode === "benchmark" && worktreeDirty) throw new Error("Use a clean experiment commit for benchmark trials");
const seedSha256 = createHash("sha256").update(readFileSync(join(root, "packages/contracts/exp-001/seed.json"))).digest("hex");
const provider = resourceProvider();
const cpu = os.cpus();
const environment = {
  os: os.type(), osRelease: os.release(), architecture: os.arch(),
  cpu: cpu[0]?.model ?? null, logicalCpus: cpu.length, availableParallelism: os.availableParallelism(),
  totalMemoryBytes: os.totalmem(), availableMemoryAtStartBytes: os.freemem(),
  node: process.version,
  npm: process.env.npm_config_user_agent?.match(/\bnpm\/([^\s]+)/)?.[1] ?? null,
  typescript: readJson(join(root, "backends/typescript/package.json")).devDependencies.typescript,
  nodeDependencies: readJson(join(root, "backends/typescript/package.json")).dependencies,
  rust: capture("rustc", ["-Vv"], join(root, "backends/rust")),
  cargo: capture("cargo", ["-V"], join(root, "backends/rust")),
  rustDependencies: Object.fromEntries(
    [...readFileSync(join(root, "backends/rust/Cargo.toml"), "utf8").matchAll(/^(\w+) = (?:\{ version = )?"=([^"]+)"/gm)]
      .map(([, key, value]) => [key, value]),
  ),
  k6: k6Version, connectionPlacement: "loopback, separate processes on the same host",
  resourceSamples: provider ? "Linux /proc at 1 second intervals" : null,
};
const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(?:K6_|EXP_|HTTP_PROXY$|HTTPS_PROXY$|ALL_PROXY$|NO_PROXY$|GOMAXPROCS$)/i.test(key)));
const writeJson = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + "\n");
const sessionId = "session-" + randomUUID();
const directory = join(values.out ? resolve(values.out) : join(root, "benchmarks/reports/exp-001"), sessionId);

for (const backend of backends) await verifyBackend(backend);
await mkdir(directory, { recursive: true });
await writeJson(join(directory, "session.json"), {
  schemaVersion: 1, experimentId: "EXP-001", sessionId, mode, gitCommit, worktreeDirty, environment,
  grid: { connections, repetitions, workloads },
});
console.log("Evidence directory:", directory);

function launchLoad(service, config, dir, phase) {
  const args = ["run", "--quiet", "--no-usage-report"];
  if (phase === "measurement") args.push("--out", "json=raw-http.json.gz");
  args.push(join(experiment, "load.k6.js"));
  return launch(k6, args, {
    cwd: dir, stdio: "inherit",
    env: {
      ...inherited,
      EXP_BASE_URL: service.base,
      EXP_WORKLOAD: config.name,
      EXP_VUS: String(config.connections),
      EXP_DURATION: (phase === "warmup" ? warmup : duration) + "s",
      EXP_ITERATIONS: values.smoke ? String(phase === "warmup" ? Math.max(4, config.connections) : 8) : "",
      EXP_SUMMARY: phase === "warmup" ? "warmup-k6.json" : "k6-summary.json",
    },
  });
}

function aggregate(summary, startupMs) {
  const metrics = summary?.metrics;
  const value = (metric, key) => metrics?.[metric]?.values?.[key] ?? null;
  return {
    requests: value("http_reqs", "count"), requestsPerSecond: value("http_reqs", "rate"),
    p50Ms: value("http_req_duration", "p(50)"), p95Ms: value("http_req_duration", "p(95)"),
    p99Ms: value("http_req_duration", "p(99)"), errorRate: value("http_req_failed", "rate"),
    unexpectedStatuses: metrics ? value("unexpected_statuses", "count") ?? 0 : null,
    transportFailures: metrics ? value("transport_failures", "count") ?? 0 : null,
    timeouts: metrics ? value("request_timeouts", "count") ?? 0 : null,
    startupMs,
  };
}

async function run(backend, name, concurrency, repetition) {
  const runId = randomUUID();
  const timestamp = new Date().toISOString();
  const dir = join(directory, runId);
  await mkdir(dir);
  const config = {
    name, connections: concurrency, repetition, mode, request: workloadDefinitions[name],
    warmupSeconds: values.smoke ? null : warmup, durationSeconds: values.smoke ? null : duration,
    warmupIterations: values.smoke ? Math.max(4, concurrency) : null,
    iterations: values.smoke ? 8 : null, timeoutSeconds: 3, gracefulStopSeconds: 4, keepAlive: true, seedSha256,
    build: backend === "typescript" ? "compiled JavaScript" : "Cargo release, locked",
    logging: "startup only",
  };
  console.log(backend, name, "connections=" + concurrency, "repetition=" + repetition);
  const errors = [];
  let samples = [];
  let service;
  try {
    service = await startBackend(backend);
  } catch {
    errors.push("Backend failed to start");
  }
  if (service) {
    try {
      await launchLoad(service, config, dir, "warmup").done;
      const measurement = launchLoad(service, config, dir, "measurement");
      const stopSamples = sampleResources(provider, service.pid, measurement.child.pid);
      try {
        await measurement.done;
      } finally {
        samples = await stopSamples();
      }
    } catch (error) {
      errors.push(error.message.startsWith(k6) ? error.message.replace(k6, "k6") : "k6 execution failed");
    } finally {
      await service.stop();
    }
  }
  let summary;
  try {
    summary = readJson(join(dir, "k6-summary.json"));
  } catch {
    errors.push("Missing k6 measurement summary");
  }
  const rawHttp = await stat(join(dir, "raw-http.json.gz")).catch(() => null);
  if (!rawHttp?.size) errors.push("Missing raw k6 measurements");
  const aggregated = aggregate(summary, service?.startupMs ?? null);
  if (!aggregated.requests || aggregated.errorRate !== 0 || (values.smoke && aggregated.requests !== 8)) {
    errors.push("Unexpected request count or error rate");
  }
  if ([aggregated.p50Ms, aggregated.p95Ms, aggregated.p99Ms].some((value) => value === null)) {
    errors.push("Missing latency percentiles");
  }
  if (provider) await writeJson(join(dir, "raw-resources.json"), samples);
  aggregated.backendResources = resourceSummary(samples, "backend");
  aggregated.driverResources = resourceSummary(samples, "driver");
  const limitations = ["Shared host and loopback", "Startup is spawn-to-ready with warm OS caches possible"];
  if (!provider) limitations.push("CPU and RSS unavailable on this host with the current sampler");
  else {
    if (aggregated.backendResources.samples < 2) limitations.push("Fewer than two backend resource samples");
    if (aggregated.driverResources.samples < 2) limitations.push("Fewer than two load-generator resource samples");
  }
  if (values.smoke) limitations.push("Smoke only. Latency and throughput are unsuitable for comparison");
  await writeJson(join(dir, "result.json"), {
    schemaVersion: 1, experimentId: "EXP-001", runId, timestamp, gitCommit, worktreeDirty, backend, environment,
    workload: config,
    raw: {
      k6: rawHttp?.size ? "raw-http.json.gz" : null,
      summary: summary ? "k6-summary.json" : null,
      resources: provider ? "raw-resources.json" : null,
    },
    aggregated, errors, limitations,
  });
  return errors.length === 0;
}

let allPassed = true;
for (let i = 0; i < repetitions; i++) {
  const order = i % 2 === 0 ? backends : [...backends].reverse();
  for (const workload of workloads) {
    for (const concurrency of connections) {
      for (const backend of order) {
        if (!(await run(backend, workload, concurrency, i + 1))) allPassed = false;
      }
    }
  }
}
if (!allPassed) process.exitCode = 1;
