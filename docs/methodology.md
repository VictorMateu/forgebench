# Benchmark methodology proposal

## Study design

The study asks how equivalent TypeScript and Rust backends behave under the same VTT workloads. The hypotheses are that latency and resource use may vary by workload and that developer effort may vary independently of runtime performance. Choose latency and error thresholds, acceptance criteria, and measurement precision before collecting comparison data. The scenarios below are plans. Their inputs and tooling will be fixed after a pilot and approval.

## Initial scenarios

| Scenario | Workload | Checks and measurements |
| --- | --- | --- |
| HTTP process baseline | Read a lightweight health endpoint with a fixed response. Measure it separately from workloads that access the database. | Confirm response parity. Measure cold readiness time, warm request latency, throughput, and process cost. |
| Authorized HTTP read | Read a campaign or room using the same memberships, fixture size, response fields, and request mix for both backends. Use k6 as the HTTP load tool candidate. | Verify object permissions and payload parity. Measure request latency, throughput, and time spent in database calls. |
| Real-time room updates | Send the same deterministic sequence of token moves and chat commands with the same room sizes, sender rates, and fan-out distribution. | Assert correct state, permissions and event order. Measure command-to-acknowledgement latency, submit-to-observe latency at authorized peers, and completed deliveries per second. |
| Reconnect and recovery | Disconnect selected clients for fixed intervals during room updates. Exercise recovery from a valid checkpoint and from one that requires a snapshot. | Verify recovered state and current permissions, including duplicates or gaps visible to the test client. Measure time from reconnect attempt to a consistent authorized view. |
| Authorization regression | Run shared negative cases with a fixed set of users, memberships and hidden objects across campaigns. Include unauthorized commands, subscriptions, and recovery reads. | Require equivalent denial behavior, unchanged protected state, and no hidden data in responses or events. Report failures in the security suite separately from load timings. |

## Execution and fairness

1. Run the shared functional and security cases before timing a scenario. Resolve parity failures before comparing that workload.
2. Use equivalent migration and seed versions, data volumes, request and command streams, payload sizes, and load schedules. Reset mutable state between trials. Document the procedure for database and cache state. Run equivalent production builds with comparable logging, limits, database pooling, and timeouts. Record any differences that cannot be controlled.
3. Record hardware and CPU allocation, OS and host or VM settings, runtime and dependency versions, build flags, container image digests, PostgreSQL settings, load tool versions, and whether the load generator shares the host. Keep network placement and resource limits fixed between paired trials. Check for load generator saturation.
4. Measure cold startup separately, from process launch to a successful readiness probe with the declared database startup and cache conditions. For warm runs, declare the warmup and measurement windows separately. Repeat trials, alternate implementation order, and record the request rates, concurrency, dataset, seed, and repetition count. Record failed runs and outliers with their causes or an explanation of exclusions.
5. Record client-observed p50, p95, and p99 latency, successful operations per second, and error and timeout rates. Capture backend process CPU and resident memory with a fixed sample interval. Document CPU normalization, the memory metric used, sampling scope, and whether throughput counts commands or deliveries. Report sample counts and variation between trials. Flag insufficient samples for stable tail estimates.
6. Separate total client latency from server processing and database time with matched instrumentation. Record database pool wait separately where possible. Use a controlled network baseline or tracing if available. State which components overlap or cannot be isolated, and state how clocks are synchronized for measurements across hosts. Record instrumentation overhead and use equivalent settings.

## Evidence and interpretation

Record the exact commands for build, startup, migrations, seeding, warmup, load, and metrics collection once those tools exist. Keep the commit, workload configuration, metadata, per-run raw data, and analysis under a documented run ID. Store small, sanitized artifacts under `benchmarks/reports/` and record an accessible location and checksum for larger artifacts. Remove secrets and private fixture content from any shared output. Keep commands, raw samples, and summaries linked under the same run ID instead of reproducing the experiment from a chart.

Report per-run results and variation across repetitions. Document uncertainty, measurement limits, and confounders such as OS scheduling, caching, runtime warmup, and database contention. Treat rates and scenarios as inputs, never as results. Phase 0 has no performance data.

Track developer effort separately using the same task definitions and acceptance tests. Record implementation and debugging time, rework, and review findings. Document prior TypeScript experience, Rust learning time, and task order as potential sources of bias. Discuss maintainability against concrete changes and review evidence.
