import { and, asc, eq, gt, placeholder } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { integer, pgSchema, text } from "drizzle-orm/pg-core";
import { Pool } from "pg";

const records = pgSchema("exp002").table("records", {
  id: integer().primaryKey(),
  groupId: integer("group_id").notNull(),
  payload: text().notNull(),
});

export function connect(connectionString: string, poolSize: number) {
  const pool = new Pool({
    connectionString,
    max: poolSize,
    connectionTimeoutMillis: 3000,
  });
  const database = drizzle(pool);
  const lookup = database
    .select()
    .from(records)
    .where(eq(records.id, placeholder("id")))
    .limit(1)
    .prepare("exp002_lookup");
  const page = database
    .select()
    .from(records)
    .where(
      and(
        eq(records.groupId, placeholder("group")),
        gt(records.id, placeholder("after")),
      ),
    )
    .orderBy(asc(records.id))
    .limit(placeholder("limit"))
    .prepare("exp002_page");

  return {
    lookup: (id: number) => lookup.execute({ id }),
    page: (group: number, after: number, limit: number) =>
      page.execute({ group, after, limit }),
    close: () => pool.end(),
  };
}

export type Store = ReturnType<typeof connect>;
