# EXP-002 local ORM pilot

Twenty-four trials completed 108,000 queries and returned 594,000 rows. Both clients passed all 19 shared checks. The SQL fixture test also verified the 100,000 rows and reader permissions. [Protocol and reproduction commands](../../../../experiments/exp-002/README.md)

## Environment

- Windows host with Docker Desktop WSL2, Linux kernel `6.18.33.2-microsoft-standard-WSL2`, Intel Core i5-13600KF.
- PostgreSQL 17.12 from `postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9`. The database container used guest logical CPUs 0–7 and the client container used 8–15. Both used the same internal Docker bridge without published ports.
- Node.js 24.22.1, Drizzle 0.45.4, node-postgres 8.23.1. Rust 1.100.1 release build, SeaORM 2.0.4, SQLx 0.9.1, Tokio 1.54.1. Lockfiles record all resolved versions.
- Both clients used the same statement timeout and pool capacity, with 100 warmup operations and 1,000 timed queries per worker. Backend order alternated across three repetitions. The clients used different runtime schedulers, and both reused prepared statements with their driver's own cache.

## Measurements

| Workload | Workers | TS / Rust queries/s | Rust/TS queries/s | TS / Rust p95 ms | Rust/TS p95 | TS / Rust CPU s per 1,000 queries | Rust/TS CPU |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| lookup | 1 | 10600 / 7732 | 0.7016 [0.6354, 0.7615] | 0.1831 / 0.2008 | 1.134 [0.9488, 1.35] | 0.09 / 0.07 | 0.7778 [0.6667, 0.875] |
| lookup | 8 | 30270 / 29890 | 0.9874 [0.9438, 1.08] | 0.477 / 0.3652 | 0.7657 [0.7493, 0.8614] | 0.04125 / 0.1075 | 2.606 [2.515, 2.875] |
| page | 1 | 6737 / 5503 | 0.8312 [0.7436, 0.8323] | 0.2558 / 0.3003 | 1.207 [1.115, 1.229] | 0.12 / 0.07 | 0.6154 [0.5833, 0.6364] |
| page | 8 | 25050 / 23580 | 0.9343 [0.878, 0.9774] | 0.5559 / 0.5042 | 0.8942 [0.8618, 0.9449] | 0.04625 / 0.1313 | 2.763 [2.676, 3.081] |

The table shows per-backend medians and the median of matched Rust/TypeScript ratios. Brackets give the observed minimum and maximum across the three repetitions. [Per-trial data](trials.json) includes p50 and p99 and the exact client CPU and elapsed times.

With one worker, TypeScript recorded higher throughput for both operations, and Rust used less sampled client CPU per 1,000 queries. At eight workers, Rust recorded lower p95 for both workloads and used more sampled client CPU. The observed eight-worker lookup throughput ratios span equality. These are exploratory observations from short, warm-cache trials on one shared host.

CPU is Linux process user plus system time sampled across the measurement sweep. At one worker, several windows were shorter than two tenths of a second, so the 10 ms process CPU tick resolution affects precision. Client latency includes pool, network, PostgreSQL, and row decoding. The pilot did not sample PostgreSQL CPU or measure its execution time separately. Longer trials with matched offered request rates and database-side counters would help distinguish throughput, latency, and CPU trade-offs.
