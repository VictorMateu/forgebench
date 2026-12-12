import assert from "node:assert/strict";
import test from "node:test";
import { Room } from "./room.ts";

const move = (commandId, expectedSeq, x = 1, y = 2) => ({
  commandId,
  expectedSeq,
  position: { x, y },
});

test("valid commands advance authoritative state and a retry is idempotent", () => {
  const room = new Room();
  assert.deepEqual(room.recover("bob"), {
    kind: "snapshot",
    seq: 0,
    position: { x: 0, y: 0 },
  });
  const first = move(100, 0);
  assert.deepEqual(room.move("alice", first), {
    kind: "applied",
    event: { seq: 1, command: first },
  });
  assert.deepEqual(room.move("alice", first), {
    kind: "duplicate",
    event: { seq: 1, command: first },
  });
  assert.deepEqual(room.move("alice", move(100, 0, 2)), {
    kind: "error",
    code: "command_conflict",
  });
  assert.deepEqual(room.move("alice", move(101, 0)), {
    kind: "error",
    code: "stale_sequence",
  });
  assert.deepEqual(room.recover("bob", 1), {
    kind: "replay",
    seq: 1,
    events: [],
  });
});

test("observers cannot move and outsiders receive neither snapshots nor history", () => {
  const room = new Room();
  assert.deepEqual(room.move("bob", move(1, 0)), {
    kind: "error",
    code: "forbidden",
  });
  assert.deepEqual(room.move("outsider", move(1, 0)), {
    kind: "error",
    code: "forbidden",
  });
  assert.deepEqual(room.recover("outsider"), {
    kind: "error",
    code: "forbidden",
  });
  assert.deepEqual(room.recover("outsider", 1), {
    kind: "error",
    code: "forbidden",
  });
  assert.deepEqual(room.recover("alice"), {
    kind: "snapshot",
    seq: 0,
    position: { x: 0, y: 0 },
  });
});

test("replay includes exactly the missed events in order", () => {
  const room = new Room();
  for (let seq = 1; seq <= 4; seq++)
    assert.equal(room.move("alice", move(seq, seq - 1)).kind, "applied");
  const reply = room.recover("bob", 1);
  assert.equal(reply.kind, "replay");
  assert.deepEqual(
    reply.events.map(({ seq }) => seq),
    [2, 3, 4],
  );
  assert.equal(reply.seq, 4);
  assert.deepEqual(room.recover("bob", 5), { kind: "error", code: "invalid" });
});

test("expired cursor receives a snapshot and expired retry does not mutate", () => {
  const room = new Room();
  for (let seq = 1; seq <= 33; seq++)
    assert.equal(room.move("alice", move(seq, seq - 1)).kind, "applied");
  assert.deepEqual(room.recover("bob", 0), {
    kind: "snapshot",
    seq: 33,
    position: { x: 1, y: 2 },
  });
  const reply = room.recover("bob", 1);
  assert.equal(reply.kind, "replay");
  assert.equal(reply.events.length, 32);
  assert.deepEqual(room.move("alice", move(1, 0)), {
    kind: "error",
    code: "stale_sequence",
  });
});

test("invalid arguments leave the room unchanged", () => {
  const room = new Room();
  assert.deepEqual(room.move("alice", move(1, 0, 8)), {
    kind: "error",
    code: "invalid",
  });
  assert.deepEqual(room.move("alice", move(0, 0)), {
    kind: "error",
    code: "invalid",
  });
  assert.deepEqual(room.move("alice", move(2, 0, 1.5)), {
    kind: "error",
    code: "invalid",
  });
  assert.deepEqual(room.recover("bob"), {
    kind: "snapshot",
    seq: 0,
    position: { x: 0, y: 0 },
  });
});
