import { createTRPCClient, httpLink, httpBatchLink } from "@trpc/client";
import type { Router } from "./server.ts";
export function rpc(base: string, transport = fetch, batch = false) {
  const link = batch ? httpBatchLink : httpLink;
  const client = createTRPCClient<Router>({
    links: [link({ url: base + "/rpc", fetch: transport })],
  });
  return (id: string) => client.getItem.query({ id });
}
