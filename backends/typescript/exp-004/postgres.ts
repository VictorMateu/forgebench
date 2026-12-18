import Fastify from "fastify";
import { initTRPC } from "@trpc/server";
import { fastifyTRPCPlugin } from "@trpc/server/adapters/fastify";
import DataLoader from "dataloader";
import pg from "pg";
import { z } from "zod";
const id = z.int().positive().max(2147483647);
const row = z.strictObject({
  id,
  groupId: z.int().min(1).max(100),
  payload: z.string().regex(/^[a-f0-9]{64}$/),
});
const output = row.nullable();
type Row = z.infer<typeof row>;
type Context = { loader: DataLoader<number, Row | null> };
const t = initTRPC.context<Context>().create({
  isDev: false,
  errorFormatter({ shape }) {
    return {
      ...shape,
      message: "Request failed",
      data: { code: shape.data.code, httpStatus: shape.data.httpStatus },
    };
  },
});
const procedure = t.procedure.input(id).output(output);
function routes(single: (key: number) => Promise<Row | null>) {
  return t.router({
    single: procedure.query(({ input }) => single(input)),
    combined: procedure.query(({ input, ctx }) => ctx.loader.load(input)),
  });
}
export type PgRouter = ReturnType<typeof routes>;
if (import.meta.main) {
  const pool = new pg.Pool({
    host: "127.0.0.1",
    port: z.coerce.number().int().positive().parse(process.env.PGPORT),
    user: "exp002_client",
    password: process.env.EXP002_READER_PASSWORD,
    database: "forgebench_exp002",
    max: 8,
    idleTimeoutMillis: 0,
    connectionTimeoutMillis: 3000,
  });
  let calls = 0;
  let elapsed = 0;
  // The fixture actor may read every group except group 2.
  async function read(keys: readonly number[]) {
    const start = performance.now();
    const result = await pool.query<Row>(
      'SELECT id, group_id AS "groupId", payload FROM exp002.records WHERE id = ANY($1::int[]) AND group_id <> 2',
      [keys],
    );
    elapsed += performance.now() - start;
    calls++;
    const byId = new Map(result.rows.map((r) => [r.id, r]));
    return keys.map((k) => byId.get(k) ?? null);
  }
  async function single(key: number) {
    return (await read([key]))[0] ?? null;
  }
  const app = Fastify();
  app.get("/records/:id", async (req, reply) => {
    const parsed = z
      .object({
        id: z
          .string()
          .regex(/^[1-9][0-9]{0,9}$/)
          .transform(Number)
          .pipe(id),
      })
      .safeParse(req.params);
    if (!parsed.success) return reply.code(400).send({});
    return output.parse(await single(parsed.data.id));
  });
  app.post("/records", async (req, reply) => {
    const parsed = id.array().min(1).max(8).safeParse(req.body);
    const mode = req.headers["x-strategy"];
    if (!parsed.success || (mode !== "single" && mode !== "combined"))
      return reply.code(400).send({});
    const records =
      mode === "combined"
        ? await read(parsed.data)
        : await Promise.all(parsed.data.map(single));
    return records.map((x) => output.parse(x));
  });
  app.setErrorHandler((_, __, reply) =>
    reply.code(500).send({ message: "Request failed" }),
  );
  await app.register(fastifyTRPCPlugin, {
    prefix: "/rpc",
    trpcOptions: {
      router: routes(single),
      createContext: (): Context => ({
        loader: new DataLoader<number, Row | null>(read, {
          cache: false,
          maxBatchSize: 8,
        }),
      }),
    },
  });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  process.on("message", () => {
    process.send?.({
      calls,
      elapsed,
      rss: process.memoryUsage.rss(),
      cpu: process.cpuUsage(),
    });
    calls = 0;
    elapsed = 0;
  });
  process.send?.(url);
}
