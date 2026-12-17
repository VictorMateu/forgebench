import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { api, checkResponse, checkSchema, input } from "./contract.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const seed = JSON.parse(readFileSync(new URL("../../packages/contracts/exp-001/seed.json", import.meta.url), "utf8"));
const first = seed[0].id;
const itemPath = "/items/{id}";
const absent = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const sample = { name: "Synthetic", quantity: 1, status: "active" };

async function request(method, path, { status, body, raw, type, code } = {}) {
  const contractPath = path.split("?")[0].startsWith("/items/") ? itemPath : path.split("?")[0];
  const options = { method, signal: AbortSignal.timeout(5000) };
  if (raw !== undefined || body !== undefined) {
    options.headers = type === false ? {} : { "content-type": type ?? "application/json" };
    options.body = raw ?? JSON.stringify(body);
  }
  const response = await fetch(new URL(path, base), options);
  const text = await response.text();
  assert.equal(response.status, status, method + " " + path + " " + text.slice(0, 400));
  if (status === 204) {
    checkResponse(method, contractPath, status, text);
    assert.equal(response.headers.get("content-type"), null);
    return;
  }
  assert.match(response.headers.get("content-type") ?? "", /^application\/json(?:;|$)/i);
  const value = JSON.parse(text);
  checkResponse(method, contractPath, status, value);
  if (code) assert.equal(value.error.code, code);
  if (status === 201) assert.equal(response.headers.get("location"), "/items/" + value.id);
  return value;
}

test("health and deterministic seed, paged in UUID order", async () => {
  assert.deepEqual(await request("GET", "/health", { status: 200 }), { status: "ok" });
  assert.deepEqual(await request("GET", "/items", { status: 200 }), {
    items: seed.slice(0, 20), total: seed.length, limit: 20, offset: 0,
  });
  assert.deepEqual(await request("GET", "/items?offset=19&limit=100", { status: 200 }), {
    items: seed.slice(19), total: seed.length, limit: 100, offset: 19,
  });
  assert.deepEqual(await request("GET", "/items?offset=1000000", { status: 200 }), {
    items: [], total: seed.length, limit: 20, offset: 1_000_000,
  });
  assert.deepEqual(await request("GET", "/items/" + first, { status: 200 }), seed[0]);
});

test("creates, reads, atomically updates, clears and deletes an item", async () => {
  checkSchema(input.CreateItem, sample);
  const created = await request("POST", "/items", { status: 201, body: sample });
  assert.deepEqual(
    { name: created.name, quantity: created.quantity, status: created.status },
    sample,
  );
  assert(!seed.some(({ id }) => id === created.id));
  assert.equal(created.description, null);
  assert.equal(created.createdAt, created.updatedAt);
  const path = "/items/" + created.id;
  assert.deepEqual(await request("GET", path, { status: 200 }), created);
  const set = { description: "Synthetic detail", quantity: 0, status: "inactive" };
  checkSchema(input.PatchItem, set);
  const updated = await request("PATCH", path, { status: 200, body: set });
  assert.deepEqual(updated, { ...created, ...set, updatedAt: updated.updatedAt });
  assert(updated.updatedAt >= created.updatedAt);
  const renamed = await request("PATCH", path, { status: 200, body: { name: "Renamed" } });
  assert.deepEqual(renamed, { ...updated, name: "Renamed", updatedAt: renamed.updatedAt });
  const cleared = await request("PATCH", path, { status: 200, body: { description: null } });
  assert.deepEqual(cleared, { ...renamed, description: null, updatedAt: cleared.updatedAt });
  assert(cleared.updatedAt >= renamed.updatedAt);
  await request("DELETE", path, { status: 204 });
  await request("GET", path, { status: 404, code: "NOT_FOUND" });
});

test("missing resources and invalid IDs give stable distinct errors", async () => {
  for (const method of ["GET", "PATCH", "DELETE"]) {
    const body = method === "PATCH" ? { name: "Synthetic" } : undefined;
    await request(method, "/items/" + absent, { status: 404, code: "NOT_FOUND", body });
    for (const invalid of ["invalid", absent.toUpperCase(), absent.replace("-4", "-3"), "a".repeat(101)]) {
      await request(method, "/items/" + invalid, { status: 400, code: "INVALID_ID", body });
    }
  }
});

test("pagination rejects unknown, duplicate, and noncanonical inputs", async () => {
  for (const query of ["limit=0", "limit=101", "offset=1000001", "offset=-1", "limit=01",
    "limit=1.0", "limit=+1", "limit=1&limit=1", "offset=0&%6fffset=1", "offset=00", "unknown=1", "limit=", "limit=1?offset=2", "?limit=1"]) {
    await request("GET", "/items?" + query, { status: 400, code: "INVALID_QUERY" });
  }
  const page = await request("GET", "/items?%6cimit=1&offset=1", { status: 200 });
  assert.deepEqual(page.items, [seed[1]]);
});

test("rejects malformed JSON, invalid encoding, and unsupported media", async () => {
  const invalidUtf8 = new Uint8Array([34, 255, 34]);
  const deeplyNested = "[".repeat(65) + "0" + "]".repeat(65);
  for (const [method, path] of [["POST", "/items"], ["PATCH", "/items/" + first]]) {
    for (const raw of ["{", "", '{"name":"\\uD800"}', '{"quantity":1e999}', invalidUtf8, deeplyNested]) {
      await request(method, path, { status: 400, code: "INVALID_JSON", raw });
    }
    for (const type of ["text/plain", "application/ld+json", false]) {
      await request(method, path, { status: 415, code: "UNSUPPORTED_MEDIA_TYPE", body: sample, type });
    }
  }
});

test("rejects bad shape, unknown fields, wrong types, enum and invariant violations", async () => {
  const invalidCreates = [null, [], "object", {}, { name: "Synthetic", quantity: 1 },
    { ...sample, id: absent }, { ...sample, name: null }, { ...sample, quantity: "1" },
    { ...sample, status: "unknown" }, { ...sample, status: "inactive" }, { ...sample, quantity: -1 },
    { ...sample, quantity: 0.5 }, { ...sample, quantity: 1_000_001 }, { ...sample, quantity: null },
    { ...sample, name: " \t\r\n" }, { ...sample, name: "😀".repeat(81) },
    { ...sample, description: "😀".repeat(257) }, { ...sample, description: 1 }];
  for (const body of invalidCreates) {
    assert.equal(input.CreateItem(body), false);
    await request("POST", "/items", { status: 400, code: "INVALID_REQUEST", body });
  }
  await request("POST", "/items", {
    status: 400, code: "INVALID_REQUEST", raw: '{"name":"Synthetic","quantity":1,"status":"active","__proto__":{}}',
  });
  const path = "/items/" + first;
  for (const body of [{}, { quantity: null }, { status: null }, { description: [] }, { extra: 1 }, { status: "inactive" }]) {
    await request("PATCH", path, { status: 400, code: "INVALID_REQUEST", body });
  }
  assert.deepEqual(await request("GET", path, { status: 200 }), seed[0]);
});

test("accepts Unicode, nulls, binary64 integer forms and numeric boundaries", async () => {
  const body = { ...sample, name: "😀".repeat(80), description: "😀".repeat(256), quantity: 1_000_000 };
  checkSchema(input.CreateItem, body);
  const high = await request("POST", "/items", { status: 201, body });
  assert.deepEqual(high.description, body.description);
  assert.equal(high.quantity, 1_000_000);
  const zero = await request("POST", "/items", {
    status: 201, raw: '{"name":"x","status":"inactive","quantity":-0.0,"description":null}',
  });
  assert.equal(zero.quantity, 0);
  const exponent = await request("POST", "/items", {
    status: 201, type: "application/json; charset=utf-8", raw: '{"name":"x","status":"active","quantity":1e0}',
  });
  assert.equal(exponent.quantity, 1);
  for (const { id } of [high, zero, exponent]) await request("DELETE", "/items/" + id, { status: 204 });
});

test("enforces the inclusive byte limit for both writing endpoints", async () => {
  const limit = api["x-max-body-bytes"];
  const payload = JSON.stringify(sample);
  const atLimit = payload.padEnd(limit, " ");
  const created = await request("POST", "/items", { status: 201, raw: atLimit });
  const path = "/items/" + created.id;
  await request("PATCH", path, { status: 200, raw: atLimit });
  for (const [method, url] of [["POST", "/items"], ["PATCH", path]]) {
    await request(method, url, { status: 413, code: "BODY_TOO_LARGE", raw: atLimit + " " });
  }
  await request("DELETE", path, { status: 204 });
});

test("concurrent writes preserve unique IDs and atomic state transitions", async () => {
  const created = await Promise.all(
    Array.from({ length: 16 }, () => request("POST", "/items", { status: 201, body: { ...sample, quantity: 0 } })),
  );
  assert.equal(new Set(created.map(({ id }) => id)).size, created.length);
  const path = "/items/" + created[0].id;
  await Promise.all([
    request("PATCH", path, { status: 200, body: { name: "Concurrent" } }),
    request("PATCH", path, { status: 200, body: { description: "Independent field" } }),
  ]);
  let state = await request("GET", path, { status: 200 });
  assert.equal(state.name, "Concurrent");
  assert.equal(state.description, "Independent field");
  const results = await Promise.all([{ status: "inactive" }, { quantity: 1 }].map((body) =>
    fetch(new URL(path, base), {
      method: "PATCH", body: JSON.stringify(body), headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(5000),
    }).then(async (response) => {
      const value = await response.json();
      checkResponse("PATCH", itemPath, response.status, value);
      if (response.status === 400) assert.equal(value.error.code, "INVALID_REQUEST");
      return response.status;
    }),
  ));
  assert.deepEqual(results.sort(), [200, 400]);
  state = await request("GET", path, { status: 200 });
  assert(state.status === "inactive" ? state.quantity === 0 : state.quantity === 1);
  await Promise.all(created.map(({ id }) => request("DELETE", "/items/" + id, { status: 204 })));
});
