import test from "node:test";
import assert from "node:assert/strict";
import { serve } from "./server.ts";
import { rest } from "./rest.ts";
import { rpc } from "./rpc.ts";
import { item } from "./schema.ts";
import seed from "../../../packages/contracts/exp-001/seed.json" with { type: "json" };
test("equivalence", async (t) => {
  const { url, app } = await serve();
  t.after(() => app.close());
  for (const get of [rest(url), rpc(url), rpc(url, fetch, true)]) {
    const rows = seed.filter((_, i) => i !== 1);
    assert.deepEqual(
      await Promise.all(rows.slice(0, 8).map((x) => get(x.id))),
      rows.slice(0, 8),
    );
    for (const row of rows) assert.deepEqual(await get(row.id), row);
    for (const [id, status] of [
      ["bad", 400],
      [seed[1].id, 404],
      ["ffffffff-ffff-4fff-8fff-ffffffffffff", 404],
    ]) {
      await assert.rejects(
        get(id),
        (e) => Number(e.data?.httpStatus ?? e.message) === status,
      );
    }
  }
  const rpcBatch = rpc(url, fetch, true);
  const mixed = await Promise.allSettled(
    [seed[0], seed[1]].map((x) => rpcBatch(x.id)),
  );
  assert.equal(mixed[0].status, "fulfilled");
  assert.equal(mixed[1].status, "rejected");
  for (const path of [
    "/items/" + seed[1].id,
    "/rpc/getItem?input=" +
      encodeURIComponent(JSON.stringify({ id: seed[1].id })),
  ]) {
    const res = await fetch(url + path);
    assert.equal(res.status, 404);
    assert.doesNotMatch(
      await res.text(),
      /Seed item|Synthetic record|stack|server\.ts/,
    );
  }
});
test("output guard and old clients", async () => {
  for (const change of [
    { quantity: "1" },
    { status: "archived" },
    { private: true },
    { name: undefined },
  ]) {
    const row = { ...seed[0], ...change };
    assert.equal(item.safeParse(row).success, false);
    for (const isRpc of [false, true]) {
      const mock = async () =>
        Response.json(isRpc ? { result: { data: row } } : row);
      const get = (isRpc ? rpc : rest)("http://localhost", mock);
      assert.deepEqual(await get(seed[0].id), JSON.parse(JSON.stringify(row)));
    }
  }
});
