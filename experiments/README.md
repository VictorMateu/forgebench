# Experiment catalog

Each experiment has a stable ID and documents a bounded engineering question. Look up the implementation, conformance checks, commands, and evidence from its protocol as they become available. The first comparison uses TypeScript and Rust.

| Experiment | Question | Status |
| --- | --- | --- |
| [EXP-001 HTTP API & Runtime Validation](exp-001/README.md) | How do equivalent TypeScript and Rust HTTP APIs differ in correctness, guarantees, performance, resource use, and developer experience? | Implemented and measured locally. See the [WSL2 benchmark and follow-up reports](../benchmarks/reports/exp-001/README.md). |
| [EXP-002 PostgreSQL Read Access](exp-002/README.md) | How do TypeScript and Rust ORM clients compare on equivalent PostgreSQL read workloads? | Drizzle and SeaORM clients verified. [Local pilot](../benchmarks/reports/exp-002/local-pilot/README.md), [stress test](../benchmarks/reports/exp-002/local-stress/README.md), and [conclusions](exp-002/README.md#conclusions) documented. |
| [EXP-003 WebSocket ordering and recovery](exp-003/README.md) | Can two clients maintain consistent room state through disconnection and recovery? | Both encrypted transports verified. [Local TLS 1.3 pilot](../benchmarks/reports/exp-003/local-tls13/README.md). |
| [EXP-004 OpenAPI and tRPC](exp-004/README.md) | How do typed HTTP clients handle contract changes and grouped reads? | [Windows pilot](../benchmarks/reports/exp-004/windows-pilot/README.md) with [added delay](../benchmarks/reports/exp-004/windows-delay/README.md) and [PostgreSQL](../benchmarks/reports/exp-004/windows-postgres/README.md) follow-ups. |

## Protocols

Create a directory under `experiments/` for each approved or proposed experiment. Document the question and scope, compared implementations, synthetic inputs, expected behavior, and acceptance criteria. For measurements, record the workload, environment, exact CLI commands, evidence locations, and limitations. Link shared contracts, implementation paths, and results as they are added. Use the same experiment ID across those locations.

The [requirements](../docs/requirements.md#experiment-families) describe additional candidate families. Follow the [methodology](../docs/methodology.md) for measured experiments and the [roadmap](../docs/roadmap.md) for approval gates.
