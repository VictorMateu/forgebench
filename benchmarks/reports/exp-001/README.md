# EXP-001 verification and measurement status

The [experiment protocol](../../../experiments/exp-001/README.md) defines the hypotheses, workloads, and reproduction commands.

## Observations

The smoke check ran on Windows x64 (10.0.22631) against clean commit `6152071bf29f862a32027fb6eed637e9d0a36380` with Node.js 24.22.1, Rust 1.100.1, and k6 2.4.0. Each backend passed all nine shared conformance tests before loading. The six workloads completed with two virtual users and eight measured requests per run. All 12 runs passed. The raw k6 samples contain 96 requests with the expected status and zero unexpected responses or transport errors.

The local evidence directory is `session-7a9394d2-5d6a-4d5b-bb33-84cac6c37d2a/`. It contains `session.json`, the generated `report.md`, and three files for each recorded measurement: k6's aggregate summary, compressed raw HTTP samples, and the portable result object. Each run also has its separate warmup summary.

TypeScript formatting, lint, type checking, type examples, build, and both unit tests passed. Rust formatting, Clippy, check, release build, both unit tests, and all nine doctests passed. OpenAPI and Compose configuration validation passed. Both npm audits and the scan of the final Cargo lockfile reported no advisories. The GitHub Actions workflow passed local actionlint validation.

## Interpretation and limits

The smoke check demonstrates that the two implementations satisfy the exercised contract and that the CLI records usable evidence. The timing sample size and execution environment cannot support conclusions about throughput, latency, or startup differences. Implementation effort was unmeasured.

Controlled measurements are pending. The Windows host runs each backend and k6 over local loopback in separate processes. The sampler supports Linux process CPU and RSS, so both metrics are unavailable from these Windows runs. Follow the protocol's controlled-run instructions when an idle Linux measurement host is available.
