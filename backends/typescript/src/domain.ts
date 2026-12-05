import { z } from "zod";
import { ApiError } from "./errors.js";

const itemId = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
const time = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
const fields = {
  name: z
    .string()
    .regex(/[^\u0009-\u000d\u0020]/)
    .refine((value) => [...value].length <= 80),
  description: z
    .string()
    .refine((value) => [...value].length <= 256)
    .nullable(),
  quantity: z.number().int().min(0).max(1_000_000),
  status: z.enum(["active", "inactive"]),
};

const createSchema = z.strictObject({
  ...fields,
  description: fields.description.optional(),
});
const patchSchema = z
  .strictObject(fields)
  .partial()
  .refine((data) => Object.keys(data).length > 0);
const itemSchema = z.strictObject({
  ...fields,
  id: itemId,
  createdAt: time,
  updatedAt: time,
});

export type Item = Readonly<z.infer<typeof itemSchema>>;
export type Create = z.infer<typeof createSchema>;
export type Patch = z.infer<typeof patchSchema>;

export function checkInvariant(item: Pick<Item, "quantity" | "status">): void {
  if (item.status === "inactive" && item.quantity !== 0) {
    throw new ApiError("INVALID_REQUEST");
  }
}

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  // JSON.parse creates an ordinary own property here. Zod skips it defensively.
  if (
    typeof input === "object" &&
    input !== null &&
    Object.hasOwn(input, "__proto__")
  ) {
    throw new ApiError("INVALID_REQUEST");
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ApiError("INVALID_REQUEST");
  return parsed.data;
}

export function parseCreate(input: unknown): Create {
  const item = parseInput(createSchema, input);
  checkInvariant(item);
  return item;
}

export function parsePatch(input: unknown): Patch {
  const patch = parseInput(patchSchema, input);
  if (patch.quantity !== undefined && patch.status !== undefined) {
    checkInvariant({ quantity: patch.quantity, status: patch.status });
  }
  return patch;
}

export function parseId(input: unknown): string {
  const parsed = itemId.safeParse(input);
  if (!parsed.success) throw new ApiError("INVALID_ID");
  return parsed.data;
}

export function parseSeed(input: unknown): Item[] {
  const items = z.array(itemSchema).parse(input);
  for (const item of items) checkInvariant(item);
  return items;
}
