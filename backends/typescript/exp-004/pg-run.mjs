import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import os from "node:os";
import assert from "node:assert/strict";
import { clients } from "./pg-client.ts";
import pkg from "./package.json" with { type: "json" };
const image =
  "postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9";
const password = () => randomBytes(24).toString("hex");
const reader = password();
const db = "forgebench_exp002";
function docker(args, input) {
  return execFileSync("docker", args, {
    input,
    encoding: "utf8",
    env: {
      ...process.env,
      POSTGRES_PASSWORD: password(),
      EXP002_READER_PASSWORD: reader,
    },
  }).trim();
}
const container = docker([
  "run",
  "-d",
  "--rm",
  "-p",
  "127.0.0.1::5432",
  "-e",
  "POSTGRES_PASSWORD",
  "-e",
  "POSTGRES_DB=" + db,
  image,
  "-c",
  "shared_preload_libraries=pg_stat_statements",
]);
function sql(input) {
  return docker(
    [
      "exec",
      "-i",
      "-e",
      "EXP002_READER_PASSWORD",
      container,
      "psql",
      "-XqAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      db,
    ],
    input,
  );
}
function expected(id) {
  if (id > 100000 || id % 100 === 2) return null;
  return {
    id,
    groupId: 1 + ((id - 1) % 100),
    payload: createHash("md5").update(String(id)).digest("hex").repeat(2),
  };
}
const groups = Array.from({ length: 64 }, (_, i) =>
  Array.from({ length: 8 }, (_, j) => {
    const id = 1 + (((8 * i + j) * 7919) % 100000);
    return id % 100 === 2 ? id + 1 : id;
  }),
);
const trials = [];
let server;
try {
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try {
      docker([
        "exec",
        container,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        "postgres",
        "-d",
        db,
      ]);
      break;
    } catch {
      if (i === 59) throw Error("Database readiness timeout");
    }
  }
  sql(
    [
      "database/migrations/exp-002/001_create_fixture.sql",
      "database/seeds/exp-002/001_synthetic_records.sql",
      "experiments/exp-002/sql/create-client.sql",
    ]
      .map((path) => readFileSync("../../../" + path, "utf8"))
      .join("\n") + "\nCREATE EXTENSION pg_stat_statements;",
  );
  execFileSync(
    process.execPath,
    ["../../../experiments/exp-002/verify-postgres.mjs", container],
    { stdio: "inherit" },
  );
  const env = {
    image,
    postgres: sql("SHOW server_version;"),
    docker: docker(["version", "--format", "{{.Server.Version}}"]),
    node: process.version,
    platform: os.platform(),
    release: os.release(),
    cpu: os.cpus()[0].model,
    logical: os.cpus().length,
    ram: os.totalmem(),
    dependencies: pkg.dependencies,
  };
  const port = docker(["port", container, "5432"]).split(":").at(-1);
  server = fork("postgres.ts", [], {
    env: { ...process.env, PGPORT: port, EXP002_READER_PASSWORD: reader },
  });
  const [url] = await once(server, "message");
  async function stats() {
    server.send("stats");
    return (await once(server, "message"))[0];
  }
  let requests = 0;
  const api = clients(url, (...args) => {
    requests++;
    return fetch(...args);
  });
  const modes = Object.keys(api);
  for (const [mode, get] of Object.entries(api)) {
    const ids = [100000, 2, 1, 1, 100001, 102, 3, 4];
    assert.deepEqual(await get(ids), ids.map(expected), mode);
    await assert.rejects(
      get([0]),
      (e) => Number(e.data?.httpStatus ?? e.message) === 400,
    );
  }
  for (const ids of [[], [...groups[0], 1]])
    await assert.rejects(api.restFull(ids), /400/);
  console.log("All six clients passed");
  sql("SELECT pg_stat_statements_reset();");
  for (let round = 0; round < 6; round++) {
    const order = modes.slice(round).concat(modes.slice(0, round));
    for (const mode of order) {
      const get = api[mode];
      for (const ids of groups.slice(0, 12))
        assert.deepEqual(await get(ids), ids.map(expected));
      const before = await stats();
      requests = 0;
      const us = [];
      const start = performance.now();
      for (const ids of groups) {
        const t = performance.now();
        const result = await get(ids);
        us.push(Math.round(1000 * (performance.now() - t)));
        assert.deepEqual(result, ids.map(expected));
      }
      const ms = performance.now() - start;
      const { calls, elapsed, rss, cpu } = await stats();
      assert.equal(requests, mode.endsWith("8") ? 512 : 64);
      assert.equal(calls, mode.endsWith("Full") ? 64 : 512);
      trials.push({
        round,
        mode,
        requests,
        calls,
        us,
        ms,
        dbCallMs: elapsed,
        rss,
        cpuMs:
          (cpu.user + cpu.system - before.cpu.user - before.cpu.system) / 1000,
      });
    }
    console.log("Completed round", round + 1);
  }
  const dbCalls = Number(
    sql(
      "SELECT sum(calls) FROM pg_stat_statements WHERE userid='exp002_client'::regrole AND query LIKE 'SELECT id,%exp002.records%'",
    ),
  );
  assert.equal(dbCalls, 6 * 76 * 34);
  writeFileSync(
    "pg-pilot.json",
    JSON.stringify({ env, dbCalls, trials }) + "\n",
    { flag: "wx" },
  );
} finally {
  server?.kill();
  docker(["stop", "-t", "2", container]);
}
