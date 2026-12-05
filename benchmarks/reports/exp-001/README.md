# EXP-001 verification and measurement status

The [experiment protocol](../../../experiments/exp-001/README.md) defines the hypotheses, workloads, and reproduction commands.

## Observations

The smoke check ran on Windows x64 (10.0.22631) against clean commit `6152071bf29f862a32027fb6eed637e9d0a36380` with Node.js 24.22.1, Rust 1.100.1, and k6 2.4.0. Each backend passed all nine shared conformance tests before loading. The six workloads completed with two virtual users and eight measured requests per run. All 12 runs passed. The raw k6 samples contain 96 requests with the expected status and zero unexpected responses or transport errors.

The local evidence directory is `session-7a9394d2-5d6a-4d5b-bb33-84cac6c37d2a/`. It contains `session.json`, the generated `report.md`, and three files for each recorded measurement: k6's aggregate summary, compressed raw HTTP samples, and the portable result object. Each run also has its separate warmup summary.

TypeScript formatting, lint, type checking, type examples, build, and both unit tests passed. Rust formatting, Clippy, check, release build, both unit tests, and all nine doctests passed. OpenAPI and Compose configuration validation passed. Both npm audits and the scan of the final Cargo lockfile reported no advisories. The GitHub Actions workflow passed local actionlint validation.

## Interpretation and limits

The smoke check demonstrates that the two implementations satisfy the exercised contract and that the CLI records usable evidence. The timing sample size and execution environment cannot support conclusions about throughput, latency, or startup differences. Implementation effort was unmeasured.

The Windows smoke runs used loopback with separate backend and k6 processes. The Linux sampler was unavailable in those runs.

## Linux WSL2 benchmark

The [experiment protocol](../../../experiments/exp-001/README.md#benchmark-and-report) defines the benchmark command. This series tests whether the difference between the two stacks varies with the operation and concurrency after confirming observable contract parity. It used the same six synthetic HTTP workloads, five concurrency levels (1, 10, 50, 100, and 250 k6 virtual users), five seconds of warmup, and 15 seconds of measurement. Each of the 30 workload and concurrency combinations has three matched repetitions. Backend order alternated as planned.

The benchmark used clean commit `8e39c8c085835c037f1ffef18de37f45151bb1df`, Node.js 24.22.1, Rust 1.100.1, and k6 2.4.0. Docker Desktop 29.9.2 ran Debian 12 on Linux WSL2 under Windows 11. Both segments used the same image, 20 logical CPUs on an Intel Core i5-13600KF, an 8 GiB container limit with no extra swap, and loopback inside a container with no external network. Nine background containers were present at the start of each segment. Their CPU was observed in a brief snapshot only.

### Completion and evidence

Both backends passed all nine shared conformance tests before each segment. All 180 planned trials completed, with zero missing trial results, unexpected statuses, transport failures, or timeouts. k6 recorded 184,191,001 measurement requests.

The first segment yielded 110 usable trials before a user-requested pause and host restart. The second segment ran the 70 outstanding trials in the original order, selecting only outstanding complete pairs. All matched pairs come from a single segment. The interrupted Rust write trial at one virtual user in repetition two was archived with its partial files, and its pair was measured from the beginning in the second segment.

- [Per-trial report](linux-wsl2-8e39c8c/report.md) lists all 180 trials. [Exact per-trial metrics](linux-wsl2-8e39c8c/trials.json) preserve the full numeric precision, failures, workload configuration, and raw file names.
- [Conformance results](linux-wsl2-8e39c8c/conformance.md) list the shared cases and outcomes for both backends in both segments.
- [Paired comparison](linux-wsl2-8e39c8c/comparison.md) and [paired statistics](linux-wsl2-8e39c8c/paired-summary.json) retain the observed variation across all three repetitions.
- [Segment manifest](linux-wsl2-8e39c8c/segment-manifest.json) identifies the resumed runs and excluded partial trial. The local session also holds Docker build inputs, execution logs, host snapshots, and recovery scripts.
- [Verification](linux-wsl2-8e39c8c/verification.json) records the trial checks. The [SHA-256 manifest](linux-wsl2-8e39c8c/raw-http.sha256) identifies the 180 compressed HTTP files by run ID and checksum.

The session was collected at `benchmarks/reports/exp-001/session-4aacd7ba-6538-4d57-8037-85e180677a5c/` in the measurement worktree. k6 emitted multiple NDJSON measurement points per request, including duration, waiting, sending and receiving times, and request outcomes. The 180 finished gzip files occupied 22,090,338,506 bytes (22.09 GB). The load script discards response bodies.

The local HTTP point streams were removed to recover disk space after the complete per-trial metrics, conformance results, and checksums were committed. The cleanup removed 180 complete streams, one partial stream, and the two stopped measurement containers that held duplicate streams. The checksum manifest now records the original files for provenance. The local session retains the k6 summaries, Linux resource samples, logs, and per-trial results. Request-level reanalysis requires a new capture.

### Results

Rust recorded higher throughput and lower client-observed p50 and p95 in every matched pair. Across the 30 combinations, the medians of the paired throughput ratios ranged from 1.02× to 5.16×. The paired median p95 was 12% to 74% lower with Rust. For invalid input at 250 virtual users, the median throughput was approximately 145,758 requests/s with Rust and 26,782 requests/s with TypeScript. For p99, the paired median favored Rust in 28 combinations. The health and lookup workloads at 10 users had ratios on both sides of 1 across repetitions.

Across the 90 runs per backend, median spawn-to-ready time was 2.95 ms for Rust and 146.19 ms for TypeScript. Median peak backend RSS was 8.11 MiB for Rust and 123.53 MiB for TypeScript. The resource metrics cover the sampled lifetime of the measurement process. k6 reached a peak sampled RSS of 5.57 GiB and exited after the HTTP window while writing compressed samples. The longest resource window was 99.1 seconds despite the roughly 15-second HTTP window, so mean sampled CPU cores represent different wall-clock intervals and should not be read as a direct comparison of serving cost.

### Interpretation

The results describe these Fastify/Zod and Axum/Tokio/Serde implementations with loopback traffic, in-memory state, and a shared k6 driver. Each observed rate combines application, kernel, and driver behavior. The restart split the series across two days, and the host snapshots capture only the start of each segment. Three repetitions show observed variation without establishing confidence intervals. To distinguish service capacity from driver constraints, repeat representative workloads on a dedicated Linux host with the generator isolated and measure server CPU over the HTTP window.

## Local CPU affinity pilot

The follow-up kept both processes on the same PC and assigned the backend and k6 disjoint guest CPU ranges. The pilot covered health, collection, and write at 10 and 100 virtual users, with three matched repetitions each. All 36 trials completed without unexpected statuses, transport errors, or timeouts. Both backends passed the nine shared conformance tests before measurement.

Rust led on median throughput in all six configurations (1.30× to 2.79×) and on p95 in every pair. CPU seconds per 1,000 requests were lower for Rust in two configurations by median and higher in four. Five of the six observed CPU ratio ranges crossed 1.0. The comparison uses constant concurrency, so the backends served different achieved request rates. A fixed-rate test at matched throughput would better isolate CPU efficiency.

The result describes this configuration with CPU affinity and k6 summary output on WSL2. The processes still share the host, kernel, and memory subsystem. The [pilot report](local-affinity-8e39c8c/report.md) links the exact per-trial metrics, window endpoints, and reproduction commands.

## Fixed-rate CPU pilot

The fixed-rate follow-up retained the same WSL2 host, disjoint guest CPU sets, and three workloads as the local affinity pilot. Both backends passed the nine shared HTTP conformance cases. All 36 trials at 1,000 or 2,000 scheduled requests/s completed without dropped iterations, unexpected statuses, transport errors, or timeouts. The k6 summaries recorded 810,040 measured requests.

Rust used less backend CPU per 1,000 completed requests and had lower client-observed p95 in all 18 matched pairs. Across the six workload and rate combinations, the median paired CPU reduction ranged from 18.8% to 44.9%, and the median paired p95 reduction ranged from 29.2% to 43.7%. With three repetitions per setting, the reported ranges describe observed variation at these rates.

The [fixed-rate report](fixed-rate-8e39c8c/report.md) links the per-trial counts, CPU counters, and k6 summaries. The [calibration record](fixed-rate-8e39c8c/calibration.json) preserves discarded scheduling attempts at higher rates. These results cover the two load levels that this PC delivered reliably and the selected three operations.
