# EXP-002 stress protocol

With the connection pool capped at 16, increase active workload workers to 8, 16, 32, and 64, then return to 8. The hypothesis is that throughput gains diminish and tail latency grows once workers wait for pool connections. Test lookup and ten-row keyset pagination separately, running one backend at a time against the same read-only fixture. Alternate backend order across three repetitions. Each worker warms up with 100 queries and measures 3,000 queries.

A successful trial completes every planned query with the expected row count. Each client command has a 55-second deadline. The runner records failed or timed-out trials and continues to the next level. Every pressure ramp ends with a low-load recovery trial. Compare the recovery run to the initial 8-worker measurement in the same repetition.

## Local Docker setup

Use the PostgreSQL 17 image and fixture setup in the [EXP-002 protocol](README.md). Place the database and client containers on a dedicated internal Docker network, with no published ports, and give them disjoint available guest CPU ranges. The recorded run used CPUs 0–7 for PostgreSQL and 8–15 for the clients.

Build the TypeScript client, then start a Linux client container with Node.js 24.22.1 and Rust 1.100.1, the repository mounted at `/workspace`, and the Rust target directory set to `/tmp/exp002-target`. The client container needs temporary registry access for a clean Rust build. The recorded client image was the pinned Linux toolchain image built for [EXP-001](../../benchmarks/reports/exp-001/local-affinity-8e39c8c/reproduce.md).

```sh
npm --prefix backends/typescript/exp-002 ci
npm --prefix backends/typescript/exp-002 run build
docker exec -w /workspace/backends/rust/exp-002 -e CARGO_TARGET_DIR=/tmp/exp002-target forgebench-exp002-client cargo build --locked --release
```

Connect both containers to the dedicated network for the run. Export `EXP002_DATABASE_URL` using the PostgreSQL container's network name, its `exp002_client` credentials, and port 5432. Run the shared checks inside the client container, then start the stress driver from the host. The last two arguments name the client and database containers.

```sh
docker exec -w /workspace -e EXP002_DATABASE_URL -e EXP002_RUST_BIN=/tmp/exp002-target/release/forgebench-exp-002-rust forgebench-exp002-client node experiments/exp-002/verify-clients.mjs
node experiments/exp-002/stress.mjs ./exp002-stress-run forgebench-exp002-client forgebench-exp002-postgres
node experiments/exp-002/report-stress.mjs ./exp002-stress-run/trials.json > ./exp002-stress-run/README.md
```

## Metrics

Client throughput, p50, p95, p99, and process CPU cover the measured queries after warmup. Between stages, the same database remains running while the driver starts a fresh client process and pool. PostgreSQL CPU comes from the database container's cgroup v2 `cpu.stat` before and after each client command. This includes connection setup, warmup, and measured queries, plus database background work inside that interval. Treat the two CPU measurements as different windows. Both containers share the same WSL2 host, kernel, and memory subsystem. The workloads use closed-loop workers, so measured throughput and latency describe the selected concurrency and pool settings.
