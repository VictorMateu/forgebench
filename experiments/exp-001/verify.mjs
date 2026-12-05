import { backends, verifyBackend } from "./processes.mjs";

const chosen = process.argv[2] ? [process.argv[2]] : backends;
for (const backend of chosen) {
  if (!backends.includes(backend)) throw new Error("Choose typescript or rust.");
  console.log("Conformance:", backend);
  await verifyBackend(backend);
}
