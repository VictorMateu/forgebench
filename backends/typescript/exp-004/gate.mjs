// Process-relative monotonic clocks differ. Use epoch-relative deadlines.
const queue = [];
function dispatch() {
  const now = performance.timeOrigin + performance.now();
  while (queue.length && queue[0].deadline <= now)
    process.send(queue.shift().id);
  if (queue.length) setImmediate(dispatch);
}
process.on("message", (entry) => {
  queue.push(entry);
  if (queue.length === 1) setImmediate(dispatch);
});
process.send("ready");
