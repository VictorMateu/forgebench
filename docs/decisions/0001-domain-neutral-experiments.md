# ADR 0001 — Organize ForgeBench around independent experiments

| Status | Date | Owner |
| --- | --- | --- |
| Accepted | 2026-11-29 | ForgeBench maintainers |

## Context

The initial Phase 0 documentation used a multiplayer RPG virtual tabletop as the case study. That plan coupled persistence, permissions, synchronization, and rendering to one application. The revised mission is a public engineering laboratory with independent, domain-neutral experiments and synthetic data. TypeScript and Rust remain the first comparison.

The repository already separates backend implementations, contracts, benchmarks, and local infrastructure. The layout should support a compiler-only experiment as readily as HTTP, database, or multi-process workloads. Evidence must be traceable to shared cases, workload inputs, and exact CLI commands.

## Options considered

| Option | Trade-offs |
| --- | --- |
| Document each experiment inside the existing technical directories | Keeps related code and drivers close. A single protocol often spans several directories, which makes discovery and tracing evidence harder across languages. |
| Add an experiment catalog and retain the shared technical directories | Gives each question a single entry point and preserves reusable contracts and infrastructure. Protocol links need maintenance as files move. |
| Place all code, contracts, drivers, and results under each experiment | Makes self-contained runs easy to locate. Can duplicate setup and conformance logic and requires moving existing shared paths before there is evidence that the split helps. |

All three layouts can support equivalent workloads and isolated data. A documentation catalog has no runtime footprint and lets the process topology and test boundaries vary with the experiment.

## Decision

Adopt independent experiment protocols and synthetic data as the public scope. Add `experiments/<id>/` for protocols and use an experiment ID to connect each protocol to its implementations, shared contracts and tests, and raw CLI evidence. Keep existing backend, benchmark, database, and infrastructure paths. Use direct commands and shared conformance cases to start, with an optional React dashboard for exploring experiments and results.

This decision records the scope and layout. The original [HTTP baseline proposal](../../experiments/http-baseline/README.md), starting contract, and tool choices each follow the repository approval boundaries. [ADR 0002](0002-exp-001-http-validation.md) records the first selected experiment.

## Consequences

Experiments can run independently and share infrastructure that serves their needs. Protocols must specify which components are in scope and which behavior is comparable. Moving implementation or result paths requires updating the corresponding protocol links.

Verify the catalog and linked documentation during Phase 0. Validate shared conformance and independent CLI reproduction during the approved pilot. Reconsider physical colocation if several experiments demonstrate recurring duplication or protocol links repeatedly break. See the [catalog](../../experiments/README.md) and [architecture](../architecture.md).
