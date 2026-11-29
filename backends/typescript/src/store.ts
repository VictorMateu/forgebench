import { randomUUID } from "node:crypto";
import { checkInvariant } from "./domain.js";
import type { Create, Item, Patch } from "./domain.js";
import { ApiError } from "./errors.js";

export class ItemStore {
  private readonly items: Map<string, Item>;

  constructor(seed: readonly Item[]) {
    this.items = new Map(seed.map((item) => [item.id, item]));
  }

  list(limit: number, offset: number) {
    const keys = [...this.items.keys()].sort().slice(offset, offset + limit);
    const items = keys.map((id) => this.get(id));
    return { items, total: this.items.size, limit, offset };
  }

  get(id: string): Item {
    const item = this.items.get(id);
    if (!item) throw new ApiError("NOT_FOUND");
    return item;
  }

  create(input: Create): Item {
    let id = randomUUID();
    while (this.items.has(id)) id = randomUUID();
    const now = new Date().toISOString();
    const item = {
      ...input,
      id,
      description: input.description ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(id, item);
    return item;
  }

  patch(id: string, patch: Patch): Item {
    const current = this.get(id);
    const now = new Date().toISOString();
    const item = {
      ...current,
      name: patch.name ?? current.name,
      description:
        patch.description === undefined
          ? current.description
          : patch.description,
      quantity: patch.quantity ?? current.quantity,
      status: patch.status ?? current.status,
      updatedAt: now < current.updatedAt ? current.updatedAt : now,
    };
    checkInvariant(item);
    this.items.set(id, item);
    return item;
  }

  delete(id: string): void {
    if (!this.items.delete(id)) throw new ApiError("NOT_FOUND");
  }
}
