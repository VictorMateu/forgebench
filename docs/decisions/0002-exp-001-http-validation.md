# ADR 0002 — Compare HTTP validation with a shared black-box contract

| Status | Date |
| --- | --- |
| Accepted for EXP-001 | 2026-11-29 |

## Context

The proposed Phase 1 pilot only defined a fixed health response. The developer selected EXP-001 with a broader HTTP contract, runtime validation, type demonstrations, and CLI measurement. This selection preserves the independent experiment layout in [ADR 0001](0001-domain-neutral-experiments.md) and replaces the pilot proposal. The catalog can grow in whichever order the developer selects.

## Options considered

| Area | Choice | Alternative and trade-off |
| --- | --- | --- |
| API | OpenAPI 3.1, language-native input validators, and mechanical verification with the same black-box tests and JSON Schema checks. | Generate server models or validators. This reduces shape duplication but creates a toolchain dependency and still needs validation of cross-field and state invariants. Native validators expose the differences being studied. |
| State | Synthetic fixture and an in-memory map in each backend. Use synchronous updates in JavaScript and a short mutex guard in Rust. | External persistence or an asynchronous actor. Both add overhead and failure modes outside the initial research question. |
| CLI load | k6 in a separate process with scripted expected statuses, native NDJSON samples, and built-in latency percentiles. The binary is pinned separately from the npm lockfiles. | Autocannon installs via npm and is convenient for HTTP/1.1, but the evaluated version resolves a transitive dependency with a published advisory. Its aggregate output would need additional instrumentation for equivalent raw evidence. |

## Decision

Keep the repository boundaries. Define URL, body, error, and pagination behavior in [OpenAPI](../../packages/contracts/exp-001/openapi.json). Use Zod and Serde plus domain checks. Verify the API document and run the same conformance suite against fresh, separately started services. Use the pinned CLI driver for both backends and record its configuration as part of the evidence.

## Consequences

Server definitions can drift until conformance detects a discrepancy. Add a shared boundary test whenever the contract changes. The fixed fixture and loopback topology support repeatability and limit generalization to other workloads. The HTTP results compare stacks. Future experiments do not need to depend on this API or load driver.
