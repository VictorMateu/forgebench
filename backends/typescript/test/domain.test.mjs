import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCreate, parsePatch } from "../dist/domain.js";
import { ItemStore } from "../dist/store.js";

test("runtime content and cross-field constraints reject structurally valid values", () => {
  assert.throws(() =>
    parseCreate({ name: " ", quantity: 0, status: "active" }),
  );
  assert.throws(() =>
    parseCreate({ name: "Synthetic", quantity: 1, status: "inactive" }),
  );
});

test("patch validation rejects invalid merged state without writing", () => {
  const store = new ItemStore([]);
  const created = store.create(
    parseCreate({ name: "Synthetic", quantity: 1, status: "active" }),
  );
  assert.throws(() =>
    store.patch(created.id, parsePatch({ status: "inactive" })),
  );
  assert.deepEqual(store.get(created.id), created);
});
