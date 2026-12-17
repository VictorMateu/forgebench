import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { validateRuns } from "./results.mjs";

const [directory] = process.argv.slice(2);
if (!directory || process.argv.length !== 3) {
  throw new Error("Usage: node report.mjs <session-directory>");
}

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const session = await readJson(join(directory, "session.json"));
if (session.experimentId !== "EXP-001" || session.schemaVersion !== 1) {
  throw new Error("Expected an EXP-001 session with schema version 1");
}
const entries = await readdir(directory, { withFileTypes: true });
const runs = [];
for (const entry of entries.filter((entry) => entry.isDirectory())) {
  try {
    const run = await readJson(join(directory, entry.name, "result.json"));
    if (run.experimentId !== session.experimentId || run.schemaVersion !== session.schemaVersion ||
        run.gitCommit !== session.gitCommit || run.workload.mode !== session.mode || run.runId !== entry.name) {
      throw new Error("Mismatched run metadata in " + entry.name);
    }
    runs.push(run);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

const number = (value) => value == null ? "—" : Number(value.toPrecision(4)).toString();
const cell = (value) => String(value).replaceAll("|", "&#124;").replace(/[\r\n]/g, " ");
const row = (values) => "| " + values.map(cell).join(" | ") + " |";
const expected = validateRuns(session, runs);
const failed = runs.filter((run) => run.errors.length > 0);
if (runs.length !== expected || failed.length) process.exitCode = 1;
const lines = [
  "# EXP-001 session " + session.sessionId,
  "",
  "- Mode: " + session.mode,
  "- Commit: `" + session.gitCommit + "` (dirty worktree: " + session.worktreeDirty + ")",
  "- Results: " + runs.length + "/" + expected + " recorded, " + failed.length + " failed, " + (expected - runs.length) + " missing",
  "- Environment: " + session.environment.os + " " + session.environment.osRelease +
    ", " + session.environment.architecture + "; " + session.environment.connectionPlacement,
  "- Environment and workload details: [session.json](session.json) and each linked run.",
  "",
];

if (session.mode === "smoke") {
  lines.push("Smoke runs check instrumentation and expected HTTP behavior. The short runs cannot support performance comparisons.", "");
} else {
  lines.push("Per-run latency and throughput are client-observed. Compare matching workloads and concurrency across all repetitions. Check driver CPU, throughput trends, and incomplete runs before interpreting stack differences.", "");
}
lines.push(
  "## Observations",
  "",
  row(["Workload", "VUs", "Repetition", "Backend", "Requests", "Req/s", "p50 ms", "p95 ms", "p99 ms", "Error %", "Ready ms", "CPU s", "Peak RSS MiB", "Driver cores", "Evidence"]),
  row(Array(15).fill("---")),
);
for (const run of runs.sort((a, b) =>
  session.grid.workloads.indexOf(a.workload.name) - session.grid.workloads.indexOf(b.workload.name) ||
  a.workload.connections - b.workload.connections ||
  a.workload.repetition - b.workload.repetition ||
  a.backend.localeCompare(b.backend))) {
  const m = run.aggregated;
  lines.push(row([
    run.workload.name, run.workload.connections, run.workload.repetition, run.backend,
    number(m.requests), number(m.requestsPerSecond), number(m.p50Ms), number(m.p95Ms), number(m.p99Ms),
    number(m.errorRate == null ? null : m.errorRate * 100), number(m.startupMs),
    number(m.backendResources.cpuSeconds),
    number(m.backendResources.peakRssBytes == null ? null : m.backendResources.peakRssBytes / 1048576),
    number(m.driverResources.meanCpuCores),
    "[" + (run.errors.length ? "Failed" : "Run") + "](" + encodeURIComponent(run.runId) + "/result.json)",
  ]));
}

lines.push("", "## Limitations", "", "— indicates an unavailable measurement.");
for (const limitation of new Set(runs.flatMap((run) => run.limitations))) {
  lines.push("- " + cell(limitation));
}
for (const run of failed) {
  lines.push("- Failed run " + run.runId + ": " + cell(run.errors.join("; ")));
}
console.log(lines.join("\n"));
