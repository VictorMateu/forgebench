import createClient from "openapi-fetch";
import type { paths } from "./bulk.generated.d.ts";
export function bulk(baseUrl: string, transport = fetch) {
  const client = createClient<paths>({ baseUrl, fetch: transport });
  return async (ids: string[]) => {
    const { data, response } = await client.POST("/bulk", { body: ids });
    if (!data) throw Error(String(response.status));
    return data;
  };
}
