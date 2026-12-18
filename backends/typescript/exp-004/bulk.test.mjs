import { serve } from "./server.ts";
import { bulk } from "./bulk.ts";
import test from "node:test";
import assert from "node:assert/strict";
import seed from "../../../packages/contracts/exp-001/seed.json" with { type: "json" };
test("bulk preserves order and duplicates and conceals restricted rows", async (t) => {
  const { url, app } = await serve(true);
  t.after(() => app.close());
  const get = bulk(url);
  const ids = seed.slice(0, 8).map((x) => x.id);
  assert.deepEqual(await get(ids), [seed[0], null, ...seed.slice(2, 8)]);
  assert.deepEqual(
    await get([ids[3], ids[1], ids[3], "ffffffff-ffff-4fff-8fff-ffffffffffff"]),
    [seed[3], null, seed[3], null],
  );
  assert.deepEqual(await get([ids[1]]), [null]);
  for (const invalid of [
    [],
    [...ids, ids[0]],
    ["bad"],
    [ids[0], 42],
    {},
    ["ffffffff-ffff-1fff-8fff-ffffffffffff"],
  ])
    await assert.rejects(get(invalid), /^Error: 400$/);
});
