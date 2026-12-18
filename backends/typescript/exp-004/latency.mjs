import { fork } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { bulk } from "./bulk.ts";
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
const gate = fork("gate.mjs");
const waiting = new Map();
let serial = 0;
async function measure(url, mode, delay, round) {
  const waits = [];
  async function transport(...args) {
    const start = performance.now();
    const id = serial++;
    await new Promise((resolve) => {
      waiting.set(id, resolve);
      gate.send({ id, deadline: performance.timeOrigin + start + delay });
    });
    waits.push(Math.round((performance.now() - start) * 1000));
    return fetch(...args);
  }
  const get = mode.startsWith("rest")
    ? rest(url, transport)
    : rpc(url, transport, mode === "batch");
  const many = bulk(url, transport);
  async function group(i) {
    const expected = Array.from(
      { length: 8 },
      (_, j) => rows[(i * 8 + j) % rows.length],
    );
    const ids = expected.map((x) => x.id);
    const start = performance.now();
    let result;
    if (mode === "bulk") result = await many(ids);
    else if (mode.endsWith("4")) {
      result = await Promise.all(ids.slice(0, 4).map((id) => get(id)));
      result.push(...(await Promise.all(ids.slice(4).map((id) => get(id)))));
    } else result = await Promise.all(ids.map((id) => get(id)));
    const us = Math.round((performance.now() - start) * 1000);
    assert.deepEqual(result, expected);
    return us;
  }
  for (let i = 0; i < 4; i++) await group(i);
  waits.length = 0;
  const us = [];
  for (let i = 0; i < 16; i++) us.push(await group(i));
  assert.equal(waits.length, ["bulk", "batch"].includes(mode) ? 16 : 128);
  trials.push({ round, delay, mode, us, waits });
}
try {
  await once(gate, "message");
  gate.on("message", (id) => {
    waiting.get(id)();
    waiting.delete(id);
  });
  const modes = ["rest8", "rpc8", "bulk", "batch", "rest4", "rpc4"];
  for (let round = 0; round < 4; round++) {
    const server = fork("server.ts", ["--bulk"]);
    try {
      const [url] = await once(server, "message");
      const delays = [1, 10, 50, 100];
      if (round % 2) delays.reverse();
      for (const delay of delays) {
        const order =
          round < 2 ? modes : [...modes.slice(3), ...modes.slice(0, 3)];
        for (const mode of round % 2 ? [...order].reverse() : order)
          await measure(url, mode, delay, round);
        console.log(round, delay);
      }
    } finally {
      server.kill();
    }
  }
  writeFileSync("latency.json", JSON.stringify({ env, trials }) + "\n", {
    flag: "wx",
  });
} finally {
  gate.kill();
}
