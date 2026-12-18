import Fastify from "fastify";
import { initTRPC, TRPCError } from "@trpc/server";
import { fastifyTRPCPlugin } from "@trpc/server/adapters/fastify";
import seed from "../../../packages/contracts/exp-001/seed.json" with { type: "json" };
import { item, input } from "./schema.ts";

const rows = new Map(seed.map((row) => [row.id, item.parse(row)]));
function lookup(id: string) {
  // The synthetic actor cannot read the second record.
  if (id === seed[1]?.id) return undefined;
  return rows.get(id);
}
const t = initTRPC.create({
  isDev: false,
  errorFormatter({ shape }) {
    return {
      ...shape,
      message: "Request failed",
      data: { code: shape.data.code, httpStatus: shape.data.httpStatus },
    };
  },
});
const router = t.router({
  getItem: t.procedure
    .input(input)
    .output(item)
    .query(({ input }) => {
      const row = lookup(input.id);
      if (!row) throw new TRPCError({ code: "NOT_FOUND" });
      return row;
    }),
});
export type Router = typeof router;
export async function serve(withBulk = false) {
  const app = Fastify();
  app.get("/items/:id", (req) => {
    const parsed = input.safeParse(req.params);
    if (!parsed.success)
      throw Object.assign(new Error("Invalid input"), { statusCode: 400 });
    const row = lookup(parsed.data.id);
    if (!row) throw Object.assign(new Error("Not found"), { statusCode: 404 });
    return item.parse(row);
  });
  if (withBulk) {
    const ids = input.shape.id.array().min(1).max(8);
    app.post("/bulk", (req) => {
      const parsed = ids.safeParse(req.body);
      if (!parsed.success)
        throw Object.assign(new Error("Invalid input"), { statusCode: 400 });
      return parsed.data.map((id) => {
        const row = lookup(id);
        return row ? item.parse(row) : null;
      });
    });
  }
  app.setErrorHandler((err: Error & { statusCode?: number }, _, reply) =>
    reply.code(err.statusCode ?? 500).send({ message: "Request failed" }),
  );
  await app.register(fastifyTRPCPlugin, {
    prefix: "/rpc",
    trpcOptions: { router },
  });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  return { url, app };
}
if (import.meta.main) {
  const { url } = await serve(process.argv.includes("--bulk"));
  process.on("message", () =>
    process.send?.({ cpu: process.cpuUsage(), rss: process.memoryUsage.rss() }),
  );
  process.send?.(url);
}
