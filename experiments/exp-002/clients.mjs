import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const defaultRust = new URL(
  "../../backends/rust/exp-002/target/release/forgebench-exp-002-rust" + (process.platform === "win32" ? ".exe" : ""),
  import.meta.url,
);

export const backends = ["typescript", "rust"];

export function run(backend, args) {
  const commands = {
    typescript: [process.execPath, fileURLToPath(new URL("../../backends/typescript/exp-002/dist/main.js", import.meta.url))],
    rust: [process.env.EXP002_RUST_BIN ?? fileURLToPath(defaultRust)],
  };
  const [command, ...prefix] = commands[backend];
  const result = spawnSync(command, [...prefix, ...args.map(String)], {
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  return result;
}
