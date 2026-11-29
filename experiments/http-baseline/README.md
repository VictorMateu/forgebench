# HTTP baseline

**Status** · Proposed for Phase 1.

## Question

Can the TypeScript and Rust backends expose equivalent HTTP behavior and run through the same reproducible CLI protocol? This pilot establishes a baseline for the load driver and evidence collection before adding dependencies such as a database.

## Scope and conformance

- Compare a minimal Node.js/Fastify service with a minimal Rust/Axum service. Verify versions and test and load tooling before adoption.
- The candidate operation is `GET /health` with HTTP `200`, an `application/json` media type, and the JSON value `{"status":"ok"}`. Approve the contract before writing a shared specification.
- Use one suite against both base URLs. Check the status, media type, and parsed payload. Serve a fixed response without persistence or external dependencies.

## CLI pilot and evidence

1. Document exact toolchain versions and the commands to build, start, and check each backend from a clean checkout.
2. Run each backend in turn under the same host settings. After conformance passes, use the same CLI driver, request pattern, warmup, duration, and concurrency. k6 is the candidate driver. Fix the pilot settings before running either implementation.
3. Record the repository commit, commands, tool versions, run settings, and raw output under `benchmarks/reports/http-baseline/<run-id>/`. Record which metrics the driver can collect consistently. Follow the [measurement methodology](../../docs/methodology.md) for a later comparison series.

Phase 1 is complete when both services pass the suite and the CLI pilot can be reproduced using the documented commands. The fixed response exercises a narrow path through each HTTP stack. Framework and runtime choices both affect the result, so interpret observations in the context of the workload and configuration. See the [Phase 1 plan](../../docs/roadmap.md#proposed-phase-1).
