# Roadmap

Each phase transition requires approval. Phase 0 documents the study and prepares the workspace. The later phases describe proposed work.

| Phase | Proposed work | Exit criteria |
| --- | --- | --- |
| 0. Foundation | Establish layout, requirements, architecture and contract proposals, benchmark methodology, ADR template, and local PostgreSQL configuration. | Required paths are present, documentation is internally consistent, and Compose configuration validates. Review open decisions and the first milestone before authorizing implementation. |
| 1. Backend baseline | Establish minimal interchangeable HTTP services and shared tests. | The same contract assertions pass for both backends in a reproducible local setup. |
| 2. Persistence and access | Introduce the shared schema, seed data, membership and role enforcement, and campaign-scoped reads. | Both backends pass shared functional and negative authorization tests. |
| 3. Multiplayer behavior | Add rooms, characters and entities, maps and tokens, dice, combat, chat, and WebSocket state recovery in equivalent slices. | Both backends pass ordering, retry, reconnect, and visibility cases. The shared React client can switch backends. |
| 4. Client validation and experiments | Exercise the browser and desktop clients, run approved workloads, and compare performance and development effort. | Commands, raw evidence, limits, and interpretation are reproducible and reviewable. |

## Proposed first milestone

Approve a small Phase 1 milestone for one lightweight HTTP route. Verify Node.js/Fastify and Rust/Axum compatibility, agree on a candidate `GET /health` contract, then implement it in both backends. Use one shared smoke test to verify the same status, content type, and payload against each service. Document the build and run commands and the exact toolchain versions. The milestone ends when the same smoke test passes from a clean checkout against each backend. PostgreSQL integration, authentication, WebSockets, and the client belong to later work.

Review [the open decisions](architecture.md#assumptions-and-open-decisions) and approve the phase transition, required dependencies, and first contract before implementation.
