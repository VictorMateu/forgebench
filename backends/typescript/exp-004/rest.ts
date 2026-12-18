import createClient from "openapi-fetch";
import type { paths } from "./generated.d.ts";
export function rest(baseUrl: string, transport = fetch) {
  const client = createClient<paths>({ baseUrl, fetch: transport });
  return async (id: string) => {
    const { data, response } = await client.GET("/items/{id}", {
      params: { path: { id } },
    });
    if (!data) throw new Error(String(response.status));
    return data;
  };
}
