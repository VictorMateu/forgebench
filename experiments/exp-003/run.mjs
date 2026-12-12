import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { WebSocket } from "../../backends/typescript/exp-003/node_modules/ws/wrapper.mjs";

const backends = ["typescript", "rust"];
const ca = readFileSync(process.env.EXP003_TLS_CA);
const token = () => randomBytes(24).toString("hex");
const origin = "https://forgebench.test";
const mode = process.argv[2] ?? "verify";

async function useServer(backend, action) {
  const tokens = { alice: token(), bob: token(), outsider: token() };
  const env = {
    ...process.env,
    EXP003_ALICE_TOKEN: tokens.alice,
    EXP003_BOB_TOKEN: tokens.bob,
    EXP003_OUTSIDER_TOKEN: tokens.outsider,
  };
  const [command, ...args] =
    backend === "typescript"
      ? [process.execPath, "backends/typescript/exp-003/server.ts"]
      : [
          process.env.EXP003_RUST_BIN ??
            join(
              "backends/rust/exp-003/target/release",
              "forgebench-exp-003-rust",
            ),
        ];
  const child = spawn(command, args, {
    env,
    stdio: ["ignore", "pipe", "inherit"],
    windowsHide: true,
  });
  const closed = new Promise((resolve) => child.once("close", resolve));
  const sockets = new Set();
  try {
    const port = await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Server readiness timeout")),
        5000,
      );
      child.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.once("close", (code) => {
        clearTimeout(timeout);
        reject(new Error("Server exited: " + code));
      });
      createInterface({ input: child.stdout }).on("line", (line) => {
        const match = /^READY (\d+)$/.exec(line);
        if (match) {
          clearTimeout(timeout);
          resolve(match[1]);
        }
      });
    });
    const target = "wss://127.0.0.1:" + port + "/room";
    await action({
      target,
      async connect(actor) {
        const socket = new WebSocket(target, {
          ca,
          agent: false,
          perMessageDeflate: false,
          handshakeTimeout: 3000,
          headers: { authorization: "Bearer " + tokens[actor], origin },
        });
        sockets.add(socket);
        socket.on("close", () => sockets.delete(socket));
        let protocol;
        let cipher;
        socket.once("upgrade", (response) => {
          protocol = response.socket.getProtocol();
          cipher = response.socket.getCipher().standardName;
        });
        const messages = inbox(socket);
        await once(socket, "open");
        assert.equal(protocol, "TLSv1.3");
        assert.equal(cipher, "TLS_AES_256_GCM_SHA384");
        return messages;
      },
      checkRejected(options, expected, targetUrl = target) {
        return new Promise((resolve, reject) => {
          const socket = new WebSocket(targetUrl, {
            ca,
            agent: false,
            perMessageDeflate: false,
            handshakeTimeout: 3000,
            ...options,
            headers: {
              authorization: "Bearer " + tokens.alice,
              origin,
              ...options.headers,
            },
          });
          socket.once("open", () => {
            socket.terminate();
            reject(new Error("Connection unexpectedly accepted"));
          });
          socket.once("error", (error) => {
            if (expected.test(error.message)) resolve();
            else reject(error);
          });
        });
      },
    });
  } finally {
    for (const socket of sockets) socket.terminate();
    child.kill();
    await closed;
  }
}

function inbox(socket) {
  const queue = [];
  let waiter;
  socket.on("message", (data) => {
    const value = JSON.parse(data.toString());
    if (waiter) {
      waiter(value);
      waiter = undefined;
    } else queue.push(value);
  });
  socket.on("error", () => {});
  return {
    send: (frame) => socket.send(JSON.stringify({ v: 1, ...frame })),
    sendRaw: (text) => socket.send(text),
    next() {
      if (queue.length) return Promise.resolve(queue.shift());
      assert.equal(waiter, undefined);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiter = undefined;
          reject(new Error("Timed out waiting for a frame"));
        }, 3000);
        waiter = (value) => {
          clearTimeout(timer);
          resolve(value);
        };
      });
    },
    async expectClosed() {
      await Promise.race([
        once(socket, "close"),
        new Promise((_, reject) => {
          const timeout = setTimeout(
            () => reject(new Error("Expected close")),
            3000,
          );
          timeout.unref();
        }),
      ]);
    },
    async disconnect() {
      const closed = once(socket, "close");
      socket.terminate();
      await closed;
    },
  };
}

const movement = (seq) => ({
  type: "move",
  commandId: seq,
  expectedSeq: seq - 1,
  position: { x: seq % 8, y: (seq + 1) % 8 },
});
const event = (seq) => {
  const { type: _type, ...command } = movement(seq);
  return { seq, command };
};
const frame = (type, body) => ({ v: 1, type, ...body });
async function move(alice, seq) {
  alice.send(movement(seq));
  assert.deepEqual(await alice.next(), frame("ack", { seq, duplicate: false }));
  assert.deepEqual(await alice.next(), frame("event", { event: event(seq) }));
}
async function joinRoom(client, after) {
  client.send({ type: "join", after });
  return client.next();
}

async function verify(server) {
  await server.checkRejected({ ca: undefined }, /certificate/i);
  await server.checkRejected(
    { servername: "wrong.invalid" },
    /certificate|altname/i,
  );
  await server.checkRejected(
    { maxVersion: "TLSv1.2" },
    /protocol version|handshake failure/i,
  );
  await server.checkRejected(
    { headers: { authorization: "Bearer invalid" } },
    /socket hang up|ECONNRESET|Parse Error: Expected HTTP/i,
    server.target.replace(/^wss:/, "ws:"),
  );
  await server.checkRejected(
    { headers: { authorization: "Bearer invalid" } },
    /401/,
  );
  await server.checkRejected(
    { headers: { authorization: ["Bearer first", "Bearer second"] } },
    /401/,
  );
  await server.checkRejected(
    { headers: { origin: "https://other.invalid" } },
    /403/,
  );
  await server.checkRejected(
    { headers: { origin: [origin, "https://other.invalid"] } },
    /403/,
  );
  await server.checkRejected({}, /404/, server.target + "?unexpected=1");
  const alice = await server.connect("alice");
  const bob = await server.connect("bob");
  const outsider = await server.connect("outsider");
  const initial = frame("snapshot", { seq: 0, position: { x: 0, y: 0 } });
  alice.send(movement(1));
  assert.deepEqual(await alice.next(), frame("error", { code: "forbidden" }));
  assert.deepEqual(await joinRoom(alice), initial);
  alice.send({ ...movement(1), position: { x: 8, y: 0 } });
  assert.deepEqual(await alice.next(), frame("error", { code: "invalid" }));
  alice.sendRaw(JSON.stringify({ v: 1, type: "join" }).padEnd(1024));
  assert.deepEqual(await alice.next(), initial);
  assert.deepEqual(await joinRoom(bob), initial);
  assert.deepEqual(
    await joinRoom(outsider),
    frame("error", { code: "forbidden" }),
  );
  bob.send(movement(1));
  assert.deepEqual(await bob.next(), frame("error", { code: "forbidden" }));
  alice.sendRaw("{");
  assert.deepEqual(await alice.next(), frame("error", { code: "invalid" }));
  await move(alice, 1);
  assert.deepEqual(await bob.next(), frame("event", { event: event(1) }));

  alice.send(movement(1));
  assert.deepEqual(
    await alice.next(),
    frame("ack", { seq: 1, duplicate: true }),
  );
  alice.send({ ...movement(1), position: { x: 0, y: 0 } });
  assert.deepEqual(
    await alice.next(),
    frame("error", { code: "command_conflict" }),
  );
  assert.deepEqual(
    await joinRoom(outsider, 0),
    frame("error", { code: "forbidden" }),
  );
  assert.deepEqual(
    await joinRoom(bob, 99),
    frame("error", { code: "invalid" }),
  );

  await bob.disconnect();
  await move(alice, 2);
  await move(alice, 3);
  const recovered = await server.connect("bob");
  recovered.send({ type: "join", after: 1 });
  await move(alice, 4);
  const reply = await recovered.next();
  assert.equal(reply.type, "replay");
  assert(reply.seq === 3 || reply.seq === 4);
  assert.deepEqual(
    reply,
    frame("replay", {
      seq: reply.seq,
      events: [2, 3, 4].slice(0, reply.seq - 1).map(event),
    }),
  );
  if (reply.seq === 3)
    assert.deepEqual(
      await recovered.next(),
      frame("event", { event: event(4) }),
    );
  await recovered.disconnect();

  const oversized = await server.connect("outsider");
  const oversizedClosed = oversized.expectClosed();
  oversized.sendRaw("x".repeat(1025));
  await oversizedClosed;
  const slow = await server.connect("bob");
  for (let seq = 5; seq <= 37; seq++) await move(alice, seq);
  for (const gap of [0, 1, 31, 32]) {
    assert.deepEqual(await joinRoom(slow, 37 - gap), frame("replay", {
      seq: 37,
      events: Array.from({ length: gap }, (_, index) => event(38 - gap + index)),
    }));
  }
  assert.deepEqual(
    await joinRoom(slow, 4),
    frame("snapshot", { seq: 37, position: movement(37).position }),
  );
  alice.send(movement(1));
  assert.deepEqual(await alice.next(), frame("error", { code: "stale_sequence" }));
  await move(alice, 38);
  assert.deepEqual(await slow.next(), frame("event", { event: event(38) }));

  const peer = await server.connect("alice");
  assert.deepEqual(await joinRoom(peer, 38), frame("replay", { seq: 38, events: [] }));
  alice.send(movement(39));
  peer.send({ ...movement(39), commandId: 40 });
  const committed = await slow.next();
  const winner = committed.event.command.commandId;
  assert([39, 40].includes(winner));
  const expected = event(39);
  expected.command.commandId = winner;
  assert.deepEqual(committed, frame("event", { event: expected }));
  for (const [client, id] of [[alice, 39], [peer, 40]]) {
    const reply = id === winner
      ? frame("ack", { seq: 39, duplicate: false })
      : frame("error", { code: "stale_sequence" });
    const received = [await client.next(), await client.next()];
    assert.deepEqual(received, id === winner ? [reply, committed] : [committed, reply]);
  }
  assert.deepEqual(await joinRoom(slow, 39), frame("replay", { seq: 39, events: [] }));

  const active = [alice, peer, slow, outsider];
  while (active.length < 32) active.push(await server.connect("bob"));
  await server.checkRejected({}, /503/);
}

function summarize(samples) {
  const ordered = [...samples].sort((a, b) => a - b);
  const percentile = (fraction) =>
    ordered[Math.ceil(ordered.length * fraction) - 1];
  return {
    count: ordered.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
  };
}

async function pilot(server) {
  const alice = await server.connect("alice");
  let bob = await server.connect("bob");
  assert.equal((await joinRoom(alice)).type, "snapshot");
  assert.equal((await joinRoom(bob)).type, "snapshot");
  let seq = 0;
  const live = [];
  for (let i = 0; i < 180; i++) {
    const start = performance.now();
    const update = move(alice, ++seq);
    const received = await bob.next();
    const duration = performance.now() - start;
    assert.deepEqual(received, frame("event", { event: event(seq) }));
    await update;
    if (i >= 30) live.push(duration);
  }

  const replay = [];
  const snapshot = [];
  for (const [gap, count, samples] of [
    [2, 30, replay],
    [33, 5, snapshot],
  ]) {
    for (let i = 0; i < count; i++) {
      const after = seq;
      await bob.disconnect();
      for (let step = 0; step < gap; step++) await move(alice, ++seq);
      const start = performance.now();
      bob = await server.connect("bob");
      const reply = await joinRoom(bob, after);
      const duration = performance.now() - start;
      const expected =
        gap <= 32
          ? frame("replay", {
              seq,
              events: Array.from({ length: gap }, (_, index) =>
                event(after + index + 1),
              ),
            })
          : frame("snapshot", { seq, position: movement(seq).position });
      assert.deepEqual(reply, expected);
      samples.push(duration);
    }
  }
  return {
    live: summarize(live),
    replay: summarize(replay),
    snapshot: summarize(snapshot),
  };
}

if (mode === "verify") {
  for (const backend of backends) {
    await useServer(backend, verify);
    console.log(
      backend +
        " verified TLS 1.3, certificate rejection, permissions, ordered replay and snapshot recovery",
    );
  }
} else if (mode === "pilot" && process.argv[3]) {
  const output = process.argv[3];
  mkdirSync(output);
  const trials = [];
  for (let repetition = 1; repetition <= 3; repetition++) {
    const order = repetition % 2 === 1 ? backends : [...backends].reverse();
    for (const backend of order) {
      try {
        await useServer(backend, async (server) => {
          trials.push({ backend, repetition, ...(await pilot(server)) });
        });
      } catch (error) {
        trials.push({ backend, repetition, error: "Pilot trial failed" });
        throw error;
      } finally {
        writeFileSync(
          join(output, "trials.json"),
          JSON.stringify(
            {
              node: process.version,
              openssl: process.versions.openssl,
              platform: process.platform,
              cpu: cpus()[0]?.model,
              logicalCpus: availableParallelism(),
              kernel: release(),
              tls: {
                version: "TLSv1.3",
                cipher: "TLS_AES_256_GCM_SHA384",
                certificate: "ECDSA P-256",
              },
              trials,
            },
            null,
            2,
          ) + "\n",
        );
      }
    }
  }
} else {
  throw new Error(
    "Usage: node run.mjs verify | pilot <new-evidence-directory>",
  );
}
