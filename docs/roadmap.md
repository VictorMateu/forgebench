# Roadmap

Each phase transition requires approval. Phase 0 prepares the laboratory and its protocols. Later work is proposed and can be prioritized by the question and dependencies of each experiment.

| Phase | Proposed work | Exit criteria |
| --- | --- | --- |
| 0. Laboratory foundation | Define the domain-neutral scope, document the architecture and methodology, and establish the experiment catalog. | Required paths are present, documentation is internally consistent, and the local Compose configuration validates. |
| 1. First comparison | Run the TypeScript and Rust HTTP baseline through a shared conformance suite and a local CLI pilot. | Both implementations pass the same suite, and a clean checkout can reproduce the pilot and its evidence layout. |
| Later experiments | Select independent protocols for types and validation, persistence and security, concurrency and real-time behavior, and other [experiment families](requirements.md#experiment-families). | Each approved protocol has defined equivalence, reproducible commands, and an interpretation appropriate to its evidence. |
| Later dashboard and desktop | Explore a shared React laboratory dashboard and desktop hosting when experiments need interactive views. | The dashboard uses bounded interfaces. Benchmarks remain independently reproducible from the CLI. |

## Proposed Phase 1

1. Approve the phase and the [HTTP baseline protocol](../experiments/http-baseline/README.md). Confirm the contract and required dependencies, then verify and record compatible Node.js/Fastify and Rust/Axum versions and the chosen test and load tools.
2. Implement the approved fixed HTTP response in each backend. Use one shared black-box suite to verify status, media type, and payload against each service.
3. Document build, startup, test, and pilot commands from a clean checkout. Use the same CLI workload against each backend in turn. Keep configuration, versions, environment metadata, and raw tool output under the same experiment ID.
4. Exit when both implementations pass conformance and the documented pilot can be reproduced. Record observed limitations and use the pilot to plan any later measured comparison.

The milestone is scoped to HTTP and the CLI pilot. Database access, authentication, WebSockets, and the dashboard have separate experiment decisions. Review [the open decisions](architecture.md#assumptions-and-open-decisions) before authorizing implementation.
