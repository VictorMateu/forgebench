import { buildSync } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import spec from "../../../packages/contracts/exp-001/openapi.json" with { type: "json" };
const dir = mkdtempSync("scratch-");
const read = (file) => readFileSync(file, "utf8");
const write = (file, data) => writeFileSync(dir + "/" + file, data);
function run(args) {
  const start = performance.now();
  const p = spawnSync(process.execPath, args, { encoding: "utf8" });
  if (p.error || p.signal || p.stderr) throw Error(String(p.error ?? p.stderr));
  return {
    ms: Math.round(performance.now() - start),
    status: p.status,
    out: p.stdout,
  };
}
const results = [];
try {
  write("tsconfig.json", read("tsconfig.json"));
  write(
    "server.ts",
    read("server.ts").replace("../../../packages", "../../../../packages"),
  );
  for (const mode of ["rest", "rpc"]) {
    const source = read(mode + ".ts");
    write(mode + ".ts", source);
    const bundle = buildSync({
      entryPoints: [mode + ".ts"],
      platform: "browser",
      format: "esm",
      bundle: true,
      minify: true,
      write: false,
    }).outputFiles[0].contents;
    const times = [];
    for (const change of [
      "warmup",
      "base",
      "base",
      "base",
      "rename",
      "quantity",
      "enum",
      "required",
    ]) {
      const doc = structuredClone(spec);
      const model = doc.components.schemas.Item;
      const props = model.properties;
      let schema = read("schema.ts");
      if (change === "rename") {
        props.label = props.name;
        delete props.name;
        model.required[model.required.indexOf("name")] = "label";
        schema = schema.replace("name: z.", "label: z.");
      }
      if (change === "quantity") {
        props.quantity = { type: "string" };
        schema = schema
          .replace(/quantity: z.int.*?,\r?\n/, "quantity: z.string(),\n")
          .replace("quantity === 0", 'quantity === "0"');
      }
      if (change === "enum") {
        props.status.enum.push("archived");
        schema = schema.replace('"inactive"]', '"inactive","archived"]');
      }
      if (change === "required") {
        doc.paths["/items/{id}"].get.parameters = [
          {
            in: "query",
            name: "scope",
            required: true,
            schema: { type: "string" },
          },
        ];
        schema = schema.replace(
          "id: z.uuidv4()",
          "id: z.uuidv4(), scope:z.string()",
        );
      }
      write("schema.ts", schema);
      let generateMs;
      if (mode === "rest") {
        write("spec.json", JSON.stringify(doc));
        const gen = run([
          "node_modules/openapi-typescript/bin/cli.js",
          dir + "/spec.json",
          "-o",
          dir + "/generated.d.ts",
        ]);
        if (gen.status) throw Error(gen.out);
        generateMs = gen.ms;
      }
      write(
        "consumer.ts",
        `import {${mode}} from "./${mode}.ts"
const row=await ${mode}("http://localhost")("id")
const name:string=row.name
const count:number=row.quantity
const status:"active"|"inactive"=row.status`,
      );
      write(
        "tsconfig.json",
        JSON.stringify({
          ...JSON.parse(read("tsconfig.json")),
          include: ["consumer.ts"],
        }),
      );
      const check = run(["node_modules/typescript/bin/tsc", "-p", dir]);
      const codes = [...check.out.matchAll(/error (TS\d+)/g)].map((x) => x[1]);
      const ok = ["warmup", "base"].includes(change);
      if (
        ok
          ? check.status !== 0
          : !check.status ||
            !check.out.includes(
              (change === "required" ? mode : "consumer") + ".ts(",
            )
      )
        throw Error(change + check.out);
      if (change !== "warmup")
        times.push({ change, generateMs, checkMs: check.ms, codes });
    }
    results.push({
      mode,
      lines: source.trim().split("\n").length,
      bytes: bundle.length,
      gzip: gzipSync(bundle).length,
      times,
    });
  }
  writeFileSync("dx.json", JSON.stringify(results, null, 2) + "\n", {
    flag: "wx",
  });
} finally {
  rmSync(dir, { recursive: true });
}
