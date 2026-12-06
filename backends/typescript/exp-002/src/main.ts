import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { connect } from "./persistence.js";
import type { Store } from "./persistence.js";

const MAX_ID = 2_147_483_647;
const ticks =
  process.platform === "linux"
    ? Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" }).trim())
    : null;

function cpuTicks(): number | null {
  if (!ticks) return null;
  const stat = readFileSync("/proc/self/stat", "utf8");
  const fields = stat
    .slice(stat.lastIndexOf(")") + 2)
    .trim()
    .split(/\s+/);
  return Number(fields[11]) + Number(fields[12]);
}

function integer(value: string | undefined, min: number, max: number): number {
  const parsed = Number(value);
  if (
    !Number.isInteger(parsed) ||
    String(parsed) !== value ||
    parsed < min ||
    parsed > max
  ) {
    throw new Error("invalid integer argument");
  }
  return parsed;
}

async function measure(
  store: Store,
  workload: "lookup" | "page",
  workers: number,
  count: number,
) {
  async function sweep(perWorker: number, recordLatency: boolean) {
    return Promise.all(
      Array.from({ length: workers }, async (_, worker) => {
        const samples: number[] = [];
        let rowCount = 0;
        for (let item = 0; item < perWorker; item++) {
          const index = item * workers + worker;
          const started = recordLatency ? performance.now() : 0;
          const rows =
            workload === "lookup"
              ? await store.lookup(1 + ((index * 7919) % 100_000))
              : await store.page(1 + (index % 100), index % 90_001, 10);
          if (recordLatency) samples.push(performance.now() - started);
          rowCount += rows.length;
        }
        return { samples, rowCount };
      }),
    );
  }

  await sweep(100, false);
  const cpuStart = cpuTicks();
  const started = performance.now();
  const completed = await sweep(count, true);
  const elapsedMs = performance.now() - started;
  const cpuEnd = cpuTicks();
  const samples = completed
    .flatMap(({ samples }) => samples)
    .sort((a, b) => a - b);
  const percentile = (fraction: number) =>
    samples[Math.ceil(samples.length * fraction) - 1];
  return {
    workload,
    workers,
    requests: samples.length,
    rows: completed.reduce((sum, worker) => sum + worker.rowCount, 0),
    elapsedMs,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    cpuSeconds:
      cpuStart === null || cpuEnd === null || !ticks
        ? null
        : (cpuEnd - cpuStart) / ticks,
  };
}

async function main() {
  const [command, first, second, third, ...extra] = process.argv.slice(2);
  if (extra.length && (command !== "bench" || extra.length > 1)) {
    throw new Error("unexpected arguments");
  }

  let poolSize = 1;
  let operation: (store: Store) => Promise<unknown>;
  if (command === "lookup" && second === undefined) {
    const id = integer(first, 1, MAX_ID);
    operation = (store) => store.lookup(id);
  } else if (command === "page") {
    const group = integer(first, 1, 100);
    const after = integer(second, 0, MAX_ID);
    const limit = integer(third, 1, 50);
    operation = (store) => store.page(group, after, limit);
  } else if (command === "bench" && (first === "lookup" || first === "page")) {
    const workers = integer(second, 1, 64);
    const count = integer(third, 1, 10_000);
    poolSize = integer(extra[0] ?? String(workers), 1, 16);
    operation = (store) => measure(store, first, workers, count);
  } else {
    throw new Error("invalid command");
  }

  const connectionString = process.env.EXP002_DATABASE_URL;
  if (!connectionString) throw new Error("database URL is required");
  const store = connect(connectionString, poolSize);
  try {
    console.log(JSON.stringify(await operation(store)));
  } finally {
    await store.close();
  }
}

main().catch(() => {
  console.error(
    "EXP-002 command failed. Check the arguments and database configuration.",
  );
  process.exitCode = 1;
});
