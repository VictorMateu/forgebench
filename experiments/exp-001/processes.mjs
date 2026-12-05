import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const experiment = fileURLToPath(new URL("./", import.meta.url));
export const backends = ["typescript", "rust"];

export function launch(command, args, options) {
  const child = spawn(command, args, { windowsHide: true, ...options });
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(command + " exited with " + (code ?? signal)));
    });
  });
  return { child, done };
}

export async function startBackend(backend) {
  const rustProgram = "forgebench-exp-001-rust" + (process.platform === "win32" ? ".exe" : "");
  const command = backend === "typescript" ? process.execPath : join(root, "backends/rust/target/release", rustProgram);
  const args = backend === "typescript" ? [join(root, "backends/typescript/dist/main.js")] : [];
  const started = performance.now();
  const { child, done } = launch(command, args, {
    cwd: root, env: { ...process.env, HOST: "127.0.0.1", PORT: "0" }, stdio: ["ignore", "pipe", "inherit"],
  });
  const lines = createInterface({ input: child.stdout });
  let timer;
  const ready = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(backend + " did not emit a readiness URL")), 10_000);
    lines.on("line", (line) => {
      const match = /^READY (http:\/\/127\.0\.0\.1:\d+)$/.exec(line);
      if (match) resolve(match[1]);
    });
  });

  async function stop() {
    child.kill();
    const closed = done.catch(() => {});
    const deadline = new AbortController();
    const timeout = delay(2000, undefined, { signal: deadline.signal }).then(() => child.kill("SIGKILL")).catch(() => {});
    await Promise.race([closed, timeout]);
    deadline.abort();
    await closed;
  }

  try {
    const base = await Promise.race([
      ready,
      done.then(() => { throw new Error(backend + " exited before readiness"); }),
    ]);
    const response = await fetch(base + "/health", { signal: AbortSignal.timeout(3000) });
    await response.arrayBuffer();
    if (!response.ok) throw new Error(backend + " failed its readiness probe");
    return { base, pid: child.pid, startupMs: performance.now() - started, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyBackend(backend) {
  const service = await startBackend(backend);
  try {
    await launch(process.execPath, ["--test", "conformance.test.mjs"], {
      cwd: experiment, env: { ...process.env, BASE_URL: service.base }, stdio: "inherit",
    }).done;
  } finally {
    await service.stop();
  }
}
