import { fork } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import { writeFileSync } from "node:fs";
import { rest } from "./rest.ts";
import { rpc } from "./rpc.ts";
import seed from "../../../packages/contracts/exp-001/seed.json" with { type: "json" };
import pkg from "./package.json" with { type: "json" };
const rows = seed.filter((_, i) => i !== 1);
const trials = [];
const env = {
  node: process.version,
  platform: os.platform(),
  release: os.release(),
  cpu: os.cpus()[0].model,
  logical: os.cpus().length,
  ram: os.totalmem(),
  dependencies: pkg.dependencies,
};
async function trial(mode, width, round) {
  const child = fork("server.ts");
  try {
    const [url] = await once(child, "message");
    async function sample() {
      child.send("sample");
      return (await once(child, "message"))[0];
    }
    let requests = 0,
      bytes = 0;
    async function transport(...args) {
      const response = await fetch(...args);
      requests++;
      if (probe) bytes += (await response.clone().arrayBuffer()).byteLength;

      return response;
    }
    const get =
      mode === "rest"
        ? rest(url, transport)
        : rpc(url, transport, mode === "batch");
    async function run(count) {
      const us = [];
      const start = performance.now();
      for (let i = 0; i < count; i += width) {
        const begin = performance.now();
        const result = await Promise.all(
          Array.from({ length: width }, (_, j) =>
            get(rows[(i + j) % rows.length].id),
          ),
        );
        us.push(Math.round((performance.now() - begin) * 1000));
        for (const [j, row] of result.entries())
          if (row.id !== rows[(i + j) % rows.length].id)
            throw Error("Wrong result");
      }
      return { us, ms: performance.now() - start };
    }
    let probe = true;
    await run(80);
    probe = false;
    await run(400);
    requests = 0;
    const before = await sample();
    const { us, ms } = await run(1600);
    const after = await sample();
    if (requests !== (mode === "batch" ? 1600 / width : 1600))
      throw Error("Request count");
    const cpuMs =
      (after.cpu.user +
        after.cpu.system -
        before.cpu.user -
        before.cpu.system) /
      1000;
    trials.push({
      mode,
      width,
      round,
      requests,
      bytes,
      cpuMs,
      rss: after.rss,
      ms,
      us,
    });
  } finally {
    child.kill();
  }
}
const modes = ["rest", "rpc", "batch"];
for (let r = 0; r < 6; r++) {
  for (const width of r % 2 ? [8, 1] : [1, 8]) {
    const order = modes.slice(0, width === 1 ? 2 : 3);
    if (r % 2) order.reverse();
    for (let i = 0; i < order.length; i++)
      await trial(order[(i + Math.floor(r / 2)) % order.length], width, r);
  }
  console.log("Round", r + 1);
}
writeFileSync("pilot.json", JSON.stringify({ env, trials }) + "\n", {
  flag: "wx",
});
