import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import { WebSocket, WebSocketServer } from "ws";
import { createSender } from "./sender.ts";
import { Room, validMove } from "./room.ts";
import type { Actor } from "./room.ts";

const frameLimit = 1024;
const inputRate = 512;
const origin = "https://forgebench.test";
const room = new Room();
const sockets = new Set<WebSocket>();
const members = new Set<WebSocket>();
const actors = new Map<string, Actor>();
for (const actor of ["alice", "bob", "outsider"] as const) {
  const token = process.env[`EXP003_${actor.toUpperCase()}_TOKEN`];
  if (
    !token ||
    !/^[a-f0-9]{48}$/.test(token) ||
    actors.has("Bearer " + token)
  ) {
    throw new Error("Provide three distinct synthetic session tokens");
  }
  actors.set("Bearer " + token, actor);
}

const server = createServer(
  {
    key: readFileSync(process.env.EXP003_TLS_KEY ?? ""),
    cert: readFileSync(process.env.EXP003_TLS_CERT ?? ""),
    minVersion: "TLSv1.3",
    maxVersion: "TLSv1.3",
    ciphers: "TLS_AES_256_GCM_SHA384",
    handshakeTimeout: 3000,
  },
  (_request, response) => response.writeHead(404).end(),
);
const transport = new WebSocketServer({
  noServer: true,
  clientTracking: false,
  maxPayload: frameLimit,
  perMessageDeflate: false,
});
const send = createSender(members);

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const numeric = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

function handle(socket: WebSocket, actor: Actor, raw: unknown) {
  if (!object(raw) || raw.v !== 1) {
    send(socket, { type: "error", code: "invalid" });
    return;
  }
  if (raw.type === "join") {
    if (
      raw.after != null &&
      (!numeric(raw.after) || raw.after < 0 || raw.after > 0xffff_ffff)
    ) {
      send(socket, { type: "error", code: "invalid" });
      return;
    }
    const result = room.recover(actor, raw.after ?? undefined);
    const { kind, ...body } = result;
    if (send(socket, { type: kind, ...body }) && kind !== "error")
      members.add(socket);
    return;
  }
  if (
    raw.type !== "move" ||
    !numeric(raw.commandId) ||
    !numeric(raw.expectedSeq) ||
    !object(raw.position) ||
    !numeric(raw.position.x) ||
    !numeric(raw.position.y)
  ) {
    send(socket, { type: "error", code: "invalid" });
    return;
  }
  const command = {
    commandId: raw.commandId,
    expectedSeq: raw.expectedSeq,
    position: { x: raw.position.x, y: raw.position.y },
  };
  if (!validMove(command)) {
    send(socket, { type: "error", code: "invalid" });
    return;
  }
  if (!members.has(socket)) {
    send(socket, { type: "error", code: "forbidden" });
    return;
  }
  const result = room.move(actor, command);
  if (result.kind === "error") {
    send(socket, { type: "error", code: result.code });
    return;
  }
  send(socket, {
    type: "ack",
    seq: result.event.seq,
    duplicate: result.kind === "duplicate",
  });
  if (result.kind === "applied") {
    for (const member of members)
      send(member, { type: "event", event: result.event });
  }
}

server.on("upgrade", (request, channel, head) => {
  const authorization = request.headersDistinct.authorization ?? [];
  const origins = request.headersDistinct.origin ?? [];
  const actor =
    authorization.length === 1 ? actors.get(authorization[0]) : undefined;
  const status =
    request.url !== "/room"
      ? "404 Not Found"
      : origins.length > 1 || (origins.length === 1 && origins[0] !== origin)
        ? "403 Forbidden"
        : !actor
          ? "401 Unauthorized"
          : sockets.size >= 32
            ? "503 Service Unavailable"
            : undefined;
  if (status || !actor) {
    channel.end(
      "HTTP/1.1 " +
        (status ?? "401 Unauthorized") +
        "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    );
    return;
  }
  transport.handleUpgrade(request, channel, head, (socket) => {
    sockets.add(socket);
    let windowStart = performance.now();
    let received = 0;
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      members.delete(socket);
      sockets.delete(socket);
    });
    socket.on("message", (data, binary) => {
      const now = performance.now();
      if (now - windowStart >= 1000) {
        windowStart = now;
        received = 0;
      }
      if (++received > inputRate) {
        socket.terminate();
        return;
      }
      if (binary) {
        send(socket, { type: "error", code: "invalid" });
        return;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(data.toString());
      } catch {
        send(socket, { type: "error", code: "invalid" });
        return;
      }
      handle(socket, actor, raw);
    });
  });
});

server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address !== "string")
    console.log("READY " + address.port);
});
