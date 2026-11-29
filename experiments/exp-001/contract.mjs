import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import SwaggerParser from "@apidevtools/swagger-parser";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const path = fileURLToPath(new URL("../../packages/contracts/exp-001/openapi.json", import.meta.url));
export const api = await SwaggerParser.validate(path);
const ajv = new Ajv({ allErrors: true });
addFormats(ajv);

export const input = Object.fromEntries(
  ["CreateItem", "PatchItem", "Item"].map((name) => [name, ajv.compile(api.components.schemas[name])]),
);

export function checkSchema(validator, value) {
  assert(validator(value), ajv.errorsText(validator.errors));
}

const responses = new Map();

export function checkResponse(method, path, status, value) {
  const key = method + " " + path + " " + status;
  let validator = responses.get(key);
  if (!validator) {
    const response = api.paths[path]?.[method.toLowerCase()]?.responses[status];
    assert(response, "Missing OpenAPI response for " + key);
    const schema = response.content?.["application/json"]?.schema;
    if (!schema) {
      assert.equal(value, "");
      return;
    }
    validator = ajv.compile(schema);
    responses.set(key, validator);
  }
  checkSchema(validator, value);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [path, methods] of Object.entries(api.paths)) {
    for (const method of ["get", "post", "patch", "delete"]) {
      if (!methods[method]) continue;
      for (const [status, response] of Object.entries(methods[method].responses)) {
        const schema = response.content?.["application/json"]?.schema;
        if (schema) ajv.compile(schema);
        else assert.equal(status, "204", method + " " + path);
      }
    }
  }
  console.log("OpenAPI and JSON Schema validation passed.");
}
