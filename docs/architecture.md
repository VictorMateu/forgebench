# Architecture proposal

## Goal and constraints

Compare equivalent implementations of independent engineering experiments. TypeScript and Rust are the first comparison. Each experiment defines its question, generic model, fixtures, contract, and execution protocol. Experiments can reuse infrastructure and select the components required by the question. A compiler experiment can run without a service, while a database access experiment uses an isolated copy of the shared schema and seed data.

## Experiment layout

The [scope ADR](decisions/0001-domain-neutral-experiments.md) records the decision to create [`experiments/`](../experiments/README.md) for protocols. Use a stable experiment ID to connect documentation, implementations, contracts, and evidence.

| Location | Responsibility |
| --- | --- |
| `experiments/<id>/` | Question, protocol, and links to the implementation, contract, and evidence as they become available |
| `backends/typescript/`, `backends/rust/` | Language-specific implementations of selected experiments |
| `packages/contracts/` | Approved schemas, shared conformance cases, and common fixture definitions |
| `database/`, `infra/` | Shared migrations and seeds where applicable, and reusable local infrastructure |
| `benchmarks/` | Workload drivers, observations, and reports grouped by experiment and run |
| `apps/web/`, `apps/desktop/` | Future shared React dashboard and candidate desktop host |

Begin with direct CLI commands and use one backend process at a time for paired HTTP runs. Keep experiment modules explicit if multiple experiments later share a backend process. A different process topology can be introduced when it is part of the experiment question. Use the catalog and documented commands for discovery. Defer plugin systems and a generic runner until repeated needs justify them.

## Boundaries and data flow

- **Transport** validates untrusted input, authenticates callers where applicable, and maps domain outcomes to the shared contract.
- **Domain** owns the experiment invariants and state transitions, independent of transport frameworks.
- **Persistence** uses shared migrations and parameterized queries when a comparison includes a database. Each implementation owns its adapter. Start paired runs with equivalent, isolated copies of the synthetic seed data.
- **Infrastructure** owns process configuration, service connectivity, and observability. Record instrumentation and logging settings for each run.

For a stateful, tenant-scoped experiment, the server derives the actor from verified credentials and validates access to the requested tenant and record before applying a transition. Apply current permissions to direct reads, live updates, and recovery. The local database service uses a bootstrap administrator. Choose least-privilege application and migration roles before adding a database-backed implementation.

## Shared contract strategy

Store approved behavioral contracts and conformance cases in `packages/contracts/`, identified by experiment. OpenAPI remains the candidate for HTTP contracts and JSON Schema for WebSocket messages and other serialized inputs where useful. Validate spec versions and tool support for the implementations being compared before adoption. Keep representative valid and invalid fixtures shared and run the same black-box cases against each implementation. Generated types can assist clients and servers, while runtime validation remains mandatory for untrusted inputs.

Document supported versions, validation rules, error codes, and compatibility behavior with each applicable schema. Where a real-time experiment supports mutation and recovery, define event types and versions, ordering scope, acknowledgement and retry semantics, and how a snapshot and subsequent events share a recovery boundary. Evaluate checkpoint retention, deduplication, and current permissions for resume before choosing a design. Avoid leaking restricted activity through recovery metadata. Contract changes require approval before adoption.

## Future dashboard

The shared React dashboard can read catalog and result metadata and interact with a selected backend through approved, bounded interfaces. Keep benchmarking commands usable from the CLI and record experiment inputs so an interactive demonstration can be reproduced where applicable. The web interface may display results and configure supported inputs. Its API surface excludes arbitrary shell execution. Evaluate a thin Tauri host independently when a desktop experiment calls for it.

## Candidate toolchains

| Area | Candidates |
| --- | --- |
| Dashboard and graphics | React, TypeScript, Vite, PixiJS |
| Desktop | Tauri 2 |
| TypeScript backend | Node.js, Fastify, Drizzle ORM, Zod |
| Rust backend | Stable Rust, Axum, Tokio, SeaORM, SQLx, Serde |
| Data and protocol | PostgreSQL, Docker Compose, OpenAPI, WebSockets |
| Testing and load | Node.js test runner, `cargo test`, k6 for HTTP |

Before adoption, check supported runtime and framework versions, OS and desktop prerequisites, compatibility with the PostgreSQL major version, and schema tooling for both backends. Record verified versions and lockfiles in the relevant milestone. Local Compose uses PostgreSQL 17 as a development default. A repeatable benchmark should record and pin the actual image tag and digest it uses.

## Assumptions and open decisions

| Area | What needs approval or evidence |
| --- | --- |
| HTTP API validation | [ADR 0002](decisions/0002-exp-001-http-validation.md) records the contract and tool choices for EXP-001. The [execution report](../benchmarks/reports/exp-001/README.md) records the local WSL2 measurements and shared-host limitations. |
| PostgreSQL reads | [ADR 0003](decisions/0003-exp-002-postgresql-orms.md) selects the ORM clients and a read-only fixture role for EXP-002. Writes and tenant isolation are outside this experiment. |
| Real-time recovery | [ADR 0004](decisions/0004-exp-003-encrypted-websockets.md) defines the EXP-003 loopback TLS and recovery model. Production identity and revocation remain open. |
| Dashboard and desktop | Decide how to expose catalog and result metadata when the dashboard is approved. Verify Tauri platform prerequisites and evaluate PixiJS for a selected rendering workload. |
| Study design | Approve the comparison environment, workload parameters, and acceptance criteria before measured trials. Use a pilot to check that the protocol is feasible. |

Phase 0 assumes local execution for the first pilot and deterministic synthetic fixtures where they support comparison. Use the [ADR template](decisions/0000-template.md) for significant decisions and consult the [roadmap](roadmap.md) for approval boundaries.
