# Architecture proposal

## Goal and constraints

Compare TypeScript and Rust implementations of the same VTT behavior. Both serve one React client and use the same PostgreSQL schema, migrations, fixtures, HTTP and WebSocket contracts, and black-box tests. The browser and desktop host must observe the same behavior. Phase 0 establishes these constraints and records candidates for approval.

## Recommended starting point

Run one modular monolith per backend, one at a time for comparable experiments. Organize domain rules around campaign membership, scenes and tokens, and room play. Keep transport, domain rules, and persistence boundaries visible within each process. Keep the desktop host thin so the same React code can connect to either backend by configuration.

| Approach | Benefits | Trade-offs |
| --- | --- | --- |
| Modular monolith in each backend | Fewer moving parts for local reproduction. Shared transactions can simplify state changes and room ordering. The same boundaries can be mirrored in both languages. | The process scales as a unit. Slow I/O and room contention can affect other features unless measured and controlled. |
| Separate campaign, room, and event services | Independent deployment and scaling if measurements show isolated bottlenecks. | Extra network costs and failure modes complicate comparable measurements, authorization, ordering, and recovery. Requires more operational work. |

A modular monolith is the recommended baseline. Start with a single backend process per run. Revisit distribution if measurements expose limits that justify it.

## Boundaries and data flow

- **Transport** authenticates callers, validates HTTP requests and WebSocket messages, and maps domain outcomes to the shared contract.
- **Domain** applies membership, visibility, dice, token movement, and turn rules. Its decisions are independent of HTTP or WebSocket frameworks.
- **Persistence** stores and reads state using the shared migrations and parameterized queries. Each implementation owns its adapter. Use isolated copies of the same seed data for experiments.
- **Infrastructure** owns process configuration, PostgreSQL connectivity, and observability. Record instrumentation and logging settings for each run.

A player submitting a token move sends intent over the transport. The backend derives the actor from verified credentials, checks campaign and room membership and control of the token, and applies the game rules before committing. Clients receive only the resulting information they are allowed to see. The same checks apply to room subscription and recovery. A campaign ID in a request is untrusted input.

Permission changes must take effect for existing subscriptions and on reconnect. Plan shared negative cases for cross-campaign access, unauthorized moves and subscriptions, client-supplied dice outcomes, and disclosure of hidden state in live delivery or recovery. The database service uses a bootstrap administrator for local setup. Application permissions and migration roles need a separate decision before connecting application code.

## Shared contract strategy

Store the approved HTTP and WebSocket contracts in `packages/contracts`. Propose OpenAPI for HTTP routes, payloads, and error responses, with JSON Schema for WebSocket commands, acknowledgements, errors, events, and snapshots. Select spec versions and validate tool support in both languages before adopting them. Keep representative valid and invalid fixtures shared across both backends and run the same black-box cases against each. Generated types can assist clients and servers, while runtime validation remains mandatory for incoming data.

Document supported versions, validation rules, error codes, and compatibility behavior next to each schema. WebSocket messages should carry a message type and explicit schema version. Define a command identifier so a client can correlate acknowledgement and retry after an ambiguous disconnect. Deduplication scope and lifetime, unknown message behavior, version negotiation, and error payloads still need agreement. Contract changes require approval before adoption.

Commit room updates in a deterministic order within each room. The protocol must specify how clients resume from a checkpoint and how a fresh authorized snapshot is obtained if recovery cannot continue from that checkpoint. Snapshot and subsequent events must agree on a recovery boundary so intervening changes are represented. Compare an opaque recovery cursor and ordering scoped to the authorized stream. Both need to avoid exposing hidden activity through metadata or gaps. Decide event retention, durability, and retry semantics before implementing recovery.

## Candidate toolchains

| Area | Candidates |
| --- | --- |
| Shared client | React, TypeScript, Vite, PixiJS |
| Desktop | Tauri 2 |
| TypeScript backend | Node.js, Fastify, Drizzle ORM, Zod |
| Rust backend | Stable Rust, Axum, Tokio, SQLx, Serde |
| Data and protocol | PostgreSQL, Docker Compose, OpenAPI, WebSockets |
| Testing and load | Vitest, `cargo test`, k6 for HTTP |

Before adoption, check supported runtime and framework versions, OS and desktop prerequisites, compatibility with the PostgreSQL major version, and schema tooling for both backends. Record verified versions and lockfiles in the relevant milestone. Local Compose uses PostgreSQL 17 as a development default. A repeatable benchmark should record and pin the actual image tag and digest it uses.

## Assumptions and open decisions

| Area | What needs approval or evidence |
| --- | --- |
| Backend baseline | Approve the initial modular monolith and first runtime/framework versions. Check build and test compatibility. |
| Identity and access | Choose session or token handling for browser, desktop, and WebSocket clients. Define role and object permissions, revocation, and the database privilege model. |
| HTTP contracts | Agree on the first route, supported OpenAPI version, compatibility rules, and error shape. |
| Room synchronization | Choose the ordering and persistence model, recovery cursor, retention, idempotency, and how to enforce current permissions on replay. Define concurrency, slow-client, and resource limits. |
| Client integration | Verify Tauri platform prerequisites and the need for PixiJS when introducing maps. |
| Study design | Approve workload parameters and run acceptance criteria after a pilot. Select the environment and process measurements before collecting comparable results. |

Phase 0 assumes local development, one backend instance per comparison run, and deterministic fixtures for comparable state. Use an [ADR](decisions/0000-template.md) for significant decisions and consult the [roadmap](roadmap.md) for approval boundaries.
