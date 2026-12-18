import createClient from "openapi-fetch";
import type { paths } from "./postgres.generated.d.ts";
import { createTRPCClient, httpBatchLink, httpLink } from "@trpc/client";
import type { PgRouter } from "./postgres.ts";
export function clients(url: string, transport: typeof fetch) {
  const rest = createClient<paths>({ baseUrl: url, fetch: transport });
  const options = { url: url + "/rpc", fetch: transport };
  const rpc = createTRPCClient<PgRouter>({ links: [httpLink(options)] });
  const batch = createTRPCClient<PgRouter>({ links: [httpBatchLink(options)] });
  async function many(ids: number[], strategy: "combined" | "single") {
    const r = await rest.POST("/records", {
      body: ids,
      params: { header: { "x-strategy": strategy } },
    });
    if (!r.response.ok) throw Error(String(r.response.status));
    return r.data;
  }
  return {
    rest8: (ids: number[]) =>
      Promise.all(
        ids.map(async (id) => {
          const r = await rest.GET("/records/{id}", {
            params: { path: { id } },
          });
          if (!r.response.ok) throw Error(String(r.response.status));
          return r.data;
        }),
      ),
    rpc8: (ids: number[]) => Promise.all(ids.map((id) => rpc.single.query(id))),
    restHttp: (ids: number[]) => many(ids, "single"),
    rpcHttp: (ids: number[]) =>
      Promise.all(ids.map((id) => batch.single.query(id))),
    restFull: (ids: number[]) => many(ids, "combined"),
    rpcFull: (ids: number[]) =>
      Promise.all(ids.map((id) => batch.combined.query(id))),
  };
}
