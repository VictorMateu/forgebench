# Roadmap

Phase 0 established the laboratory and its protocols. The developer selects experiments independently based on the research question and dependencies. Each selection and any change that crosses the repository's approval boundaries requires explicit approval.

| Work | Scope | Evidence |
| --- | --- | --- |
| Phase 0 foundation | Define the domain-neutral scope, document the architecture and methodology, and establish the experiment catalog. | Repository checks and the scope ADR. |
| [EXP-001](../experiments/exp-001/README.md) | Compare equivalent HTTP APIs and runtime validation using TypeScript and Rust. | Shared conformance, type demonstrations, reproducible CLI smoke, and [local WSL2 benchmark results](../benchmarks/reports/exp-001/README.md). A dedicated host would support validation at higher sustained rates. |

The [experiment families](requirements.md#experiment-families) are available for future selection. The [open architectural decisions](architecture.md#assumptions-and-open-decisions) apply when a selected experiment needs them.
