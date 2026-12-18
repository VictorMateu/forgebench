import seed from "../../../packages/contracts/exp-001/seed.json" with { type: "json" };
import { writeFileSync } from "node:fs";
const timers = [];
for (let i = 0; i < 100; i++) {
  const start = performance.now();
  await new Promise((resolve) => setTimeout(resolve));
  timers.push(Math.round((performance.now() - start) * 1000));
}
writeFileSync("timers.json", JSON.stringify(timers) + "\n", { flag: "wx" });
const runs = [];
let checksum = 0;
for (let round = -2; round < 6; round++) {
  for (const mode of round % 2 ? ["rpc", "rest"] : ["rest", "rpc"]) {
    const values = seed.map((row) =>
      mode === "rest" ? row : { result: { data: row } },
    );
    const strings = values.map((v) => JSON.stringify(v));
    const start = performance.now();
    for (let i = 0; i < 100000; i++)
      checksum += JSON.stringify(values[i % values.length]).length;
    const middle = performance.now();
    for (let i = 0; i < 100000; i++) {
      const value = JSON.parse(strings[i % strings.length]);
      checksum += (mode === "rest" ? value : value.result.data).quantity;
    }
    const end = performance.now();
    if (round >= 0)
      runs.push({
        mode,
        round,
        stringifyMs: middle - start,
        parseMs: end - middle,
      });
  }
}
writeFileSync("json-cost.json", JSON.stringify({ runs, checksum }) + "\n", {
  flag: "wx",
});
