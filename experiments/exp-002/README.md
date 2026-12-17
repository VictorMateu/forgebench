# EXP-002 — PostgreSQL Read Access

At matched PostgreSQL read workloads, how do TypeScript and Rust ORM clients differ in result parity, client-observed latency, throughput, and client CPU cost?

## Scope and design

Use a standalone CLI client per language, a common PostgreSQL 17 instance, and matching indexed lookup and keyset pagination workloads. Drizzle with node-postgres implements the TypeScript reads. SeaORM with its PostgreSQL backend and Tokio implements the Rust reads. Their typed APIs own query construction in the persistence modules. Migration, fixture, and reference SQL remain versioned separately. See [ADR 0003](../../docs/decisions/0003-exp-002-postgresql-orms.md).

The hypothesis is that indexed lookup and multi-row decoding will show different latency and client CPU ratios. The magnitude and direction remain empirical. The pilot measures these ORM and driver stacks together with their runtimes and PostgreSQL over a local connection.

## Shared inputs and reads

The [migration](../../database/migrations/exp-002/001_create_fixture.sql) creates the experiment schema and a role with schema usage and table SELECT. Apply the [seed](../../database/seeds/exp-002/001_synthetic_records.sql) as the fixture owner. The fixture contains 100,000 deterministic records, distributed evenly among 100 groups. The payload is a reproducible 64-byte synthetic value.

| Workload | Parameters | Expected behavior |
| --- | --- | --- |
| [Primary-key lookup](sql/lookup.sql) | Positive signed 32-bit integer ID | One row for a present ID, zero rows for a missing ID. |
| [Keyset page](sql/page.sql) | Group 1–100, exclusive nonnegative signed 32-bit cursor, limit 1–50 | Matching rows in ascending ID order, from zero to the requested limit. |

Both clients accept canonical decimal arguments and return a JSON array with `id`, `groupId`, and `payload`. They bind validated values through the ORM. A failed command exits with status 1 and a general error that excludes connection details. The [shared client checks](verify-clients.mjs) cover input boundaries, present and absent IDs, complete row values, ordering, and the maximum page size.

The benchmark clients use a login with membership in `exp002_reader` and a three-second statement timeout. Use disposable synthetic credentials, supplied through the environment. The bootstrap user creates the schema and fixture. The [SQL check](sql/verify.sql) compares the reference queries and checks effective reader membership and denied writes and schema creation as the client login.

## Reproduce locally

Install Node.js from [.node-version](../../.node-version), the [pinned Rust toolchain](../../backends/rust/rust-toolchain.toml), and Docker. Run the setup against a disposable PostgreSQL instance. Export local-only values for `POSTGRES_PASSWORD` and `EXP002_READER_PASSWORD` before running these commands. The example maps PostgreSQL to an available loopback port using Docker.

```sh
npm --prefix backends/typescript/exp-002 ci
npm --prefix backends/typescript/exp-002 run build
(cd backends/rust/exp-002 && cargo build --locked --release)

docker run --detach --rm --name forgebench-exp002-postgres --publish 127.0.0.1::5432 --env POSTGRES_PASSWORD --env POSTGRES_DB=forgebench_exp002 postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9
docker exec forgebench-exp002-postgres pg_isready -h 127.0.0.1 -U postgres -d forgebench_exp002
docker cp database/migrations/exp-002/001_create_fixture.sql forgebench-exp002-postgres:/tmp/exp002-migration.sql
docker cp database/seeds/exp-002/001_synthetic_records.sql forgebench-exp002-postgres:/tmp/exp002-seed.sql
docker cp experiments/exp-002/sql/create-client.sql forgebench-exp002-postgres:/tmp/create-client.sql
docker exec --env EXP002_READER_PASSWORD forgebench-exp002-postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d forgebench_exp002 -f /tmp/exp002-migration.sql -f /tmp/exp002-seed.sql -f /tmp/create-client.sql
node experiments/exp-002/verify-postgres.mjs forgebench-exp002-postgres
docker port forgebench-exp002-postgres 5432
```

Set `EXP002_DATABASE_URL` to the URL for `exp002_client`, using the loopback port reported above and its URL-encoded password. Wait for a successful readiness check before loading the fixture. The benchmark may use `sslmode=disable` within the isolated local setup. Choose an evidence path whose parent directory exists and stop the database when finished.

```sh
node experiments/exp-002/verify-clients.mjs
node experiments/exp-002/pilot.mjs ./exp002-local-run
docker stop forgebench-exp002-postgres
```

Set `EXP002_RUST_BIN` if Cargo built the binary into a custom target directory. The SQL, permission, and client checks passed locally using PostgreSQL 17.12. The reference SQL is for verification and migrations. Both measured clients construct their reads through their ORM.

The pilot validates the returned workload, workers, counts and timings before saving a successful trial. Invalid output, timeouts and client failures produce a failed trial and stop the pilot. Raw process output is not copied into evidence. The stress runner continues after failed trials. Its report requires the exact documented matrix and excludes failures from statistics. Verify the fixture and clients separately; trial summaries do not establish that these checks ran.

## Measured pilot protocol

Use one client process per trial and match the maximum pool size and workers at 1 and 8. Give each worker 100 warmup operations, then 1,000 measured operations while keeping one query in flight per worker. The request trace is deterministic for each configuration. Lookup samples existing IDs and page returns ten rows. Alternate execution order across three repetitions. Record request count, full row count, p50/p95/p99 database-client latency, throughput and Linux client CPU seconds. The client latency includes the query, pool access, and result decoding. PostgreSQL execution time is not measured separately in this pilot.

Both drivers reuse prepared statements. Their caching, scheduling, and decoding behavior are part of the observed stack. The [pilot report](../../benchmarks/reports/exp-002/local-pilot/README.md) records the environment and limits. Follow the [benchmark methodology](../../docs/methodology.md) when extending the series.

## Stress test

The [stress protocol](stress.md) increases workers to 64 against a fixed 16-connection pool, then checks whether performance recovers at eight workers. The [local stress report](../../benchmarks/reports/exp-002/local-stress/README.md) compares throughput, tail latency, and client and database CPU under this pressure.

## Conclusions

- **Correctness.** In the original runs, Drizzle and SeaORM passed the same 19 client cases, and the fixture checks verified the read-only role. The pilot completed 24 trials and 108,000 queries. The stress series completed all 60 trials and 4,608,000 queries, including the recovery stages.
- **Low concurrency.** In the one-worker pilot, Drizzle completed more queries per second for both workloads. SeaORM used less measured client CPU per 1,000 queries. PostgreSQL CPU was outside the scope of that pilot.
- **Pressure at the pool limit.** With 16 workers and 16 connections, SeaORM completed 54–71% more queries per second and had 52–56% lower p99 by the median of matched ratios. Drizzle used less measured client CPU and PostgreSQL CPU per 1,000 queries. Those CPU counters cover different windows, and the clients achieved different rates.
- **More workers and recovery.** Raising concurrency from 16 to 64 changed median throughput by −11% to +8% across the four client and workload combinations. Median p99 rose to 2.7–4.2 times its value at 16 workers. After returning to eight workers, every trial completed, although median SeaORM pagination throughput reached 92% of its initial eight-worker value with a fresh client pool.

Sixteen workers is a practical starting point for this fixture and pool on the tested PC. Longer paired runs at the same offered rate, with client and PostgreSQL CPU sampled over the same measurement window, would clarify the efficiency trade-off. The current evidence applies to these stacks, workloads, and local WSL2 configuration.
