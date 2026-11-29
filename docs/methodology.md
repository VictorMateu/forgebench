# Benchmark methodology proposal

## Study design

Define a question and comparison unit for each experiment. Identify what varies, what stays fixed, and how to establish equivalence. Compiler guarantees and negative security cases can be evaluated as correctness evidence. Performance experiments also need a measurable hypothesis, acceptance criteria, and target precision before collecting comparison data. Use a pilot to check workload inputs and tooling before approving a measured series. Record each protocol in the [experiment catalog](../experiments/README.md).

## Initial scenarios

| Scenario | Workload | Checks and measurements |
| --- | --- | --- |
| [HTTP process baseline](../experiments/http-baseline/README.md) | Read a lightweight endpoint with a fixed response. Use k6 as the HTTP load tool candidate. | Confirm response parity. Measure cold readiness time separately from warm request latency, throughput, and process cost. |
| Validation and serialization | Submit identical valid, malformed, and boundary-case synthetic records. | Compare accepted inputs and error semantics. Record compile-time guarantees separately from runtime behavior. |
| Database access | Read generated records using the same query semantics, data volumes, and request mix. | Verify result parity. Measure request latency, throughput, and time spent in database calls. |
| Real-time updates | Send a deterministic sequence of versioned record updates with the same client counts, sender rates, and fan-out. | Assert authorized state and event order. Measure acknowledgement latency, time to observe committed updates, and completed deliveries per second. |
| Reconnect and recovery | Disconnect selected clients for fixed intervals during updates. Exercise recovery from a valid checkpoint and from one that requires a snapshot. | Verify recovered state and current permissions, including duplicates or gaps visible to the test client. Measure time from reconnect attempt to a consistent authorized view. |
| Tenant isolation | Run shared negative cases with synthetic identities and protected records in separate tenants. Include disallowed reads, commands, subscriptions, and recovery reads where applicable. | Require equivalent denials, unchanged protected state, and absence of restricted data in outputs. Report security results separately from load timings. |

## Execution and fairness

1. Run the applicable shared functional and security cases before timing a scenario. Resolve parity failures before comparing that workload.
2. Use equivalent migration and seed versions, data volumes, request and command streams, payload sizes, and load schedules. Reset mutable state between trials. Document the procedure for database and cache state. Run equivalent production builds with comparable logging, limits, database pooling, and timeouts. Record any differences that cannot be controlled.
3. Record hardware and CPU allocation, OS and host or VM settings, runtime and dependency versions, build flags, container image digests, PostgreSQL settings, load tool versions, and whether the load generator shares the host. Keep network placement and resource limits fixed between paired trials. Check for load generator saturation.
4. Measure cold startup separately, from process launch to a successful readiness probe with the declared database startup and cache conditions. For warm runs, declare the warmup and measurement windows separately. Repeat trials, alternate implementation order, and record the request rates, concurrency, dataset, seed, and repetition count. Record failed runs and outliers with their causes or an explanation of exclusions.
5. For service workloads, record client-observed p50, p95, and p99 latency, successful operations per second, and error and timeout rates. Capture backend process CPU and resident memory with a fixed sample interval. Document CPU normalization, the memory metric used, sampling scope, and the unit of throughput. For other workloads, define comparable measurements in the experiment protocol. Report sample counts and variation between trials. Flag insufficient samples for stable tail estimates.
6. Separate total client latency from server processing and database time with matched instrumentation. Record database pool wait separately where possible. Use a controlled network baseline or tracing if available. State which components overlap or cannot be isolated, and state how clocks are synchronized for measurements across hosts. Record instrumentation overhead and use equivalent settings.

## Evidence and interpretation

Record the exact CLI commands for the applicable build, startup, migrations, seeding, warmup, load, and metrics collection steps. Keep the commit, workload configuration, metadata, per-run raw data, and analysis under a documented run ID. Store small, sanitized artifacts under `benchmarks/reports/<experiment-id>/<run-id>/` and record an accessible location and checksum for larger artifacts. Use synthetic datasets and check public artifacts for secrets and private information, including request headers and environment metadata. Keep raw samples and summaries distinct and link both to the commands for the same run.

Report per-run results and variation across repetitions. Document uncertainty, measurement limits, and confounders such as OS scheduling, caching, runtime warmup, and database contention. Treat rates and scenarios as inputs, never as results. Phase 0 has no performance data.

Track developer effort separately using the same task definitions and acceptance tests. Record implementation and debugging time, rework, and review findings. Document prior TypeScript experience, Rust learning time, and task order as potential sources of bias. Discuss maintainability against concrete changes and review evidence.
