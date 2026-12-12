import { WebSocket } from "ws";

const queueLimit = 64;

export function createSender(members: Set<WebSocket>) {
  const pending = new WeakMap<WebSocket, number>();

  function disconnect(socket: WebSocket) {
    members.delete(socket);
    pending.delete(socket);
    socket.terminate();
  }

  return function send(socket: WebSocket, body: object): boolean {
    const count = pending.get(socket) ?? 0;
    if (socket.readyState !== WebSocket.OPEN || count >= queueLimit) {
      disconnect(socket);
      return false;
    }
    pending.set(socket, count + 1);
    socket.send(JSON.stringify({ v: 1, ...body }), (error) => {
      const current = pending.get(socket);
      if (current === undefined) return;
      if (error) disconnect(socket);
      else pending.set(socket, current - 1);
    });
    return true;
  };
}
