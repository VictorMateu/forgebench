import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

export function resourceProvider() {
  if (process.platform !== "linux") return null;
  try {
    const sysconf = (key) => Number(execFileSync("getconf", [key], { encoding: "utf8" }).trim());
    const ticks = sysconf("CLK_TCK");
    const pageSize = sysconf("PAGESIZE");
    return ticks > 0 && pageSize > 0 ? { ticks, pageSize } : null;
  } catch {
    return null;
  }
}

async function point(pid, provider) {
  try {
    const [stat, statm] = await Promise.all([
      readFile("/proc/" + pid + "/stat", "utf8"),
      readFile("/proc/" + pid + "/statm", "utf8"),
    ]);
    const fields = stat.slice(stat.lastIndexOf(")") + 2).trim().split(/\s+/);
    return {
      cpuSeconds: (Number(fields[11]) + Number(fields[12])) / provider.ticks,
      rssBytes: Number(statm.trim().split(/\s+/)[1]) * provider.pageSize,
    };
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ESRCH") return null;
    throw error;
  }
}

export function sampleResources(provider, backendPid, driverPid) {
  const observations = [];
  if (!provider || !backendPid || !driverPid) return async () => observations;
  const started = performance.now();
  let pending;
  const collect = () => {
    if (pending) return;
    pending = Promise.all([point(backendPid, provider), point(driverPid, provider)])
      .then(([backend, driver]) => observations.push({ elapsedMs: performance.now() - started, backend, driver }))
      .catch(() => observations.push({ elapsedMs: performance.now() - started, backend: null, driver: null }))
      .finally(() => { pending = undefined; });
  };
  collect();
  const timer = setInterval(collect, 1000);
  return async () => {
    clearInterval(timer);
    await pending;
    return observations;
  };
}

export function resourceSummary(samples, name) {
  const valid = samples.filter((sample) => sample[name] !== null);
  if (valid.length < 2) return { samples: valid.length, cpuSeconds: null, meanCpuCores: null, peakRssBytes: null };
  const first = valid[0];
  const last = valid.at(-1);
  const cpuSeconds = last[name].cpuSeconds - first[name].cpuSeconds;
  return {
    samples: valid.length,
    cpuSeconds,
    meanCpuCores: cpuSeconds / ((last.elapsedMs - first.elapsedMs) / 1000),
    peakRssBytes: Math.max(...valid.map((sample) => sample[name].rssBytes)),
  };
}
