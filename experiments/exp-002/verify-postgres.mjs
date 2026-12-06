import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const [container] = process.argv.slice(2);
if (!container || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(container)) {
  throw new Error("Usage: node verify-postgres.mjs <isolated-exp-002-container>");
}

const sql = (name) => readFileSync(new URL("./sql/" + name + ".sql", import.meta.url), "utf8");
const input = sql("verify").replace(/\{\{(lookup|page)\}\}/g, (_marker, name) => sql(name).trimEnd());
const output = execFileSync("docker", [
  "exec", "-i", container, "psql", "-X", "-qAt",
  "--set", "ON_ERROR_STOP=1", "--username", "postgres", "--dbname", "forgebench_exp002",
], { encoding: "utf8", input });

const [preamble, ...sections] = output.split(/^@([a-z-]+)\r?$/m);
assert.equal(preamble.trim(), "");
const results = new Map();
for (let index = 0; index < sections.length; index += 2) {
  const name = sections[index];
  assert(!results.has(name), "Repeated SQL check " + name);
  results.set(name, sections[index + 1].trim());
}

function row(id, group) {
  const payload = createHash("md5").update(String(id)).digest("hex").repeat(2);
  return [id, group, payload].join("|");
}

const [version, ...counts] = results.get("fixture").split(/\r?\n/);
assert.match(version, /^PostgreSQL 17\./);
assert.deepEqual(counts, ["100000", "100"]);

const expected = new Map([
  ["first-record", row(1, 1)],
  ["last-record", row(100000, 100)],
  ["absent-record", ""],
  ["first-page", [row(1, 1), row(101, 1), row(201, 1)].join("\n")],
  ["exclusive-cursor", [row(201, 1), row(301, 1)].join("\n")],
  ["last-page", row(100000, 100)],
  ["empty-page", ""],
  ["max-limit", Array.from({ length: 50 }, (_, index) => row(1 + index * 100, 1)).join("\n")],
  ["permissions", ""],
  ["unchanged-record", row(1, 1)],
]);
results.delete("fixture");
assert.deepEqual(results, expected);

console.log(version);
console.log("EXP-002 PostgreSQL smoke passed: 100,000 rows, 100 groups, lookup, paging, and reader permission checks.");
