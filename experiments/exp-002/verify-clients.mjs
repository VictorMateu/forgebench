import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { backends, run } from "./clients.mjs";

function record(id, groupId) {
  return { id, groupId, payload: createHash("md5").update(String(id)).digest("hex").repeat(2) };
}

const cases = [
  [["lookup", "1"], [record(1, 1)]],
  [["lookup", "100000"], [record(100000, 100)]],
  [["lookup", "100001"], []],
  [["lookup", "2147483647"], []],
  [["page", "1", "0", "3"], [record(1, 1), record(101, 1), record(201, 1)]],
  [["page", "1", "101", "2"], [record(201, 1), record(301, 1)]],
  [["page", "100", "99999", "50"], [record(100000, 100)]],
  [["page", "100", "100000", "50"], []],
  [["page", "1", "0", "50"], Array.from({ length: 50 }, (_, index) => record(index * 100 + 1, 1))],
  [["bench", "lookup", "65", "1", "16"]],
  [["bench", "lookup", "1", "1", "17"]],
  [["bench", "lookup", "1", "1", "0"]],
  [["bench", "lookup", "0", "1", "1"]],
  [["lookup", "01"]],
  [["lookup", "+1"]],
  [["lookup", "1", "extra"]],
  [["page", "1", "2147483647", "1"], []],
  [["page", "1", "2147483648", "1"]],
  [["lookup", "0"]],
  [["lookup", "2147483648"]],
  [["lookup", "1\n"]],
  [["lookup", "1 OR 1 = 1"]],
  [["page", "0", "0", "1"]],
  [["page", "101", "0", "1"]],
  [["page", "1", "-1", "1"]],
  [["page", "1", "0", "0"]],
  [["page", "1", "0", "51"]],
  [["page", "1", "0"]],
];

for (const backend of backends) {
  for (const [args, expected] of cases) {
    const result = run(backend, args);
    if (expected === undefined) {
      assert.equal(result.status, 1, backend + " rejected " + JSON.stringify(args));
      assert.equal(result.stdout, "");
      assert.equal(result.stderr.trim(), "EXP-002 command failed. Check the arguments and database configuration.");
    } else {
      assert.equal(result.status, 0, backend + " reads " + JSON.stringify(args) + ": " + result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), expected);
    }
  }
  console.log(backend + " passed " + cases.length + " shared cases");
}
