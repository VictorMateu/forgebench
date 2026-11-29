---
name: benchmark-engineering
description: Design and execute reproducible performance experiments comparing TypeScript, Rust, infrastructure, and real-time systems. Use for benchmarks, profiling, and performance claims.
---

# Benchmark Engineering

## Procedure

1. Define a measurable hypothesis.
2. Define workload and acceptance criteria.
3. Verify functional equivalence.
4. Fix dataset, concurrency, and environment.
5. Record toolchain and dependency versions.
6. Separate application, database, and network
   measurements where possible.
7. Run warmups and repeated measurements.
8. Capture p50, p95, p99, throughput, CPU,
   and memory when applicable.
9. Save raw results and execution commands.
10. Analyze variance, bottlenecks, and limitations.

## Fairness Rules

- Do not change workloads between implementations.
- Do not hide outliers without justification.
- Do not compare debug and release builds.
- Do not confuse client-perceived latency with
  server processing time.
- Do not report hypothetical values as results.
- Repeat experiments after meaningful changes.

## Required Output

- Hypothesis
- Environment
- Methodology
- Raw result locations
- Summary metrics
- Limitations
- Interpretation
- Recommended next experiment

Never fabricate benchmark results.
