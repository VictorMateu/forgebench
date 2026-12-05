import { readFileSync } from "node:fs";
import Fastify from "fastify";
import type { FastifyRequest } from "fastify";
import { parseCreate, parseId, parsePatch, parseSeed } from "./domain.js";
import { ApiError, errors } from "./errors.js";
import { ItemStore } from "./store.js";

const bodyLimit = 4096;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function wireJson(value: unknown, depth = 0): boolean {
  if (typeof value === "string") return value.isWellFormed();
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || value === null) return true;
  return (
    depth < 64 &&
    Object.entries(value).every(
      ([key, entry]: [string, unknown]) =>
        key.isWellFormed() && wireJson(entry, depth + 1),
    )
  );
}

function parseJson(body: Buffer): unknown {
  try {
    const value: unknown = JSON.parse(decoder.decode(body));
    if (!wireJson(value)) throw new ApiError("INVALID_JSON");
    return value;
  } catch {
    throw new ApiError("INVALID_JSON");
  }
}

async function requireJson(request: FastifyRequest): Promise<void> {
  const essence = request.headers["content-type"]
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (essence !== "application/json")
    throw new ApiError("UNSUPPORTED_MEDIA_TYPE");
}

function pagination(url: string) {
  const marker = url.indexOf("?");
  const query = new URLSearchParams(
    marker === -1 ? "" : "?" + url.slice(marker + 1),
  );
  const numbers = new Map<string, number>();
  for (const [key, value] of query) {
    if (
      (key !== "limit" && key !== "offset") ||
      numbers.has(key) ||
      !/^(?:0|[1-9][0-9]*)$/.test(value)
    ) {
      throw new ApiError("INVALID_QUERY");
    }
    numbers.set(key, Number(value));
  }
  const limit = numbers.get("limit") ?? 20;
  const offset = numbers.get("offset") ?? 0;
  if (limit < 1 || limit > 100 || offset > 1_000_000)
    throw new ApiError("INVALID_QUERY");
  return { limit, offset };
}

export function buildApp() {
  const seed: unknown = JSON.parse(
    readFileSync(
      new URL("../../../packages/contracts/exp-001/seed.json", import.meta.url),
      "utf8",
    ),
  );
  const store = new ItemStore(parseSeed(seed));
  const app = Fastify({
    logger: false,
    bodyLimit,
    routerOptions: { maxParamLength: 16_384 },
  });
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    "application/json",
    { parseAs: "buffer" },
    (_request, body, done) => {
      try {
        if (!Buffer.isBuffer(body)) throw new ApiError("INVALID_JSON");
        done(null, parseJson(body));
      } catch (error) {
        done(error instanceof ApiError ? error : new ApiError("INVALID_JSON"));
      }
    },
  );
  app.setErrorHandler((error, _request, reply) => {
    const frameworkCode =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;
    const code =
      error instanceof ApiError
        ? error.code
        : frameworkCode === "FST_ERR_CTP_BODY_TOO_LARGE"
          ? "BODY_TOO_LARGE"
          : frameworkCode === "FST_ERR_CTP_INVALID_MEDIA_TYPE"
            ? "UNSUPPORTED_MEDIA_TYPE"
            : "INTERNAL_ERROR";
    const [status, message] = errors[code];
    return reply.code(status).send({ error: { code, message } });
  });
  app.setNotFoundHandler((_request, reply) => {
    const [status, message] = errors.NOT_FOUND;
    return reply.code(status).send({ error: { code: "NOT_FOUND", message } });
  });
  app.get("/health", async () => ({ status: "ok" }));
  app.get("/items", async (request) => {
    const { limit, offset } = pagination(request.url);
    return store.list(limit, offset);
  });
  app.get<{ Params: { id: string } }>("/items/:id", async (request) =>
    store.get(parseId(request.params.id)),
  );
  app.post<{ Body: unknown }>(
    "/items",
    { onRequest: requireJson },
    async (request, reply) => {
      const item = store.create(parseCreate(request.body));
      return reply
        .code(201)
        .header("location", "/items/" + item.id)
        .send(item);
    },
  );
  app.patch<{ Params: { id: string }; Body: unknown }>(
    "/items/:id",
    { onRequest: requireJson },
    async (request) => {
      const id = parseId(request.params.id);
      return store.patch(id, parsePatch(request.body));
    },
  );
  app.delete<{ Params: { id: string } }>(
    "/items/:id",
    async (request, reply) => {
      store.delete(parseId(request.params.id));
      return reply.code(204).send();
    },
  );
  return app;
}
