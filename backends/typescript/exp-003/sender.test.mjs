import assert from "node:assert/strict";
import test from "node:test";
import { WebSocket } from "ws";
import { createSender } from "./sender.ts";

function subscriber() {
  return {
    readyState: WebSocket.OPEN,
    callbacks: [],
    send(_message, callback) {
      this.callbacks.push(callback);
    },
    terminate() {
      this.readyState = WebSocket.CLOSED;
    },
  };
}

test("overflow evicts only the stalled subscriber and late callbacks cannot rejoin it", () => {
  const slow = subscriber();
  const fast = subscriber();
  const members = new Set([slow, fast]);
  const send = createSender(members);
  for (let seq = 1; seq <= 64; seq++) {
    assert.equal(send(slow, { seq }), true);
  }
  assert.equal(slow.callbacks.length, 64);
  assert.equal(send(slow, { seq: 65 }), false);
  assert.equal(slow.readyState, WebSocket.CLOSED);
  for (const complete of slow.callbacks) complete();
  assert.deepEqual([...members], [fast]);
  assert.equal(send(fast, { seq: 65 }), true);
});

test("completed writes free capacity and a failed write removes the subscriber", () => {
  const socket = subscriber();
  const members = new Set([socket]);
  const send = createSender(members);
  for (let seq = 1; seq <= 65; seq++) {
    assert.equal(send(socket, { seq }), true);
    socket.callbacks.shift()();
  }
  assert.equal(send(socket, { seq: 66 }), true);
  socket.callbacks.shift()(new Error("write failed"));
  assert.equal(members.size, 0);
  assert.equal(socket.readyState, WebSocket.CLOSED);
});
