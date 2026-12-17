# Roadmap

Phase 0 established the laboratory and its protocols. The developer selects experiments independently based on the research question and dependencies. Each selection and any change that crosses the repository's approval boundaries requires explicit approval.

| Work | Scope | Evidence |
| --- | --- | --- |
| Phase 0 foundation | Define the domain-neutral scope, document the architecture and methodology, and establish the experiment catalog. | Repository checks and the scope ADR. |
| [EXP-001](../experiments/exp-001/README.md) | Compare equivalent HTTP APIs and runtime validation using TypeScript and Rust. | Shared conformance, type demonstrations, reproducible CLI smoke, and [local WSL2 benchmark results](../benchmarks/reports/exp-001/README.md). A dedicated host would support validation at higher sustained rates. |
| [EXP-002](../experiments/exp-002/README.md) | Compare PostgreSQL reads through Drizzle and SeaORM. | Shared client and role checks, [pilot](../benchmarks/reports/exp-002/local-pilot/README.md) and [stress series](../benchmarks/reports/exp-002/local-stress/README.md). |
| [EXP-003](../experiments/exp-003/README.md) | Verify encrypted WebSocket ordering and recovery. | Shared TLS and recovery checks and [local pilot](../benchmarks/reports/exp-003/local-tls13/README.md). |

The [experiment families](requirements.md#experiment-families) are available for future selection. The [open architectural decisions](architecture.md#assumptions-and-open-decisions) apply when a selected experiment needs them.
