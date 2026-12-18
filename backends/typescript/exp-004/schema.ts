import { z } from "zod";
export const input = z.strictObject({ id: z.uuidv4() });
export const item = z
  .strictObject({
    id: input.shape.id,
    name: z.string().min(1).max(80),
    description: z.string().max(256).nullable(),
    quantity: z.int().min(0).max(1000000),
    status: z.enum(["active", "inactive"]),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .refine((row) => row.status === "active" || row.quantity === 0);
