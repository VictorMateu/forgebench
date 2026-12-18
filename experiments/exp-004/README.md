# EXP-004 - OpenAPI and tRPC

Can both clients detect the same four breaking edits? Does grouping eight reads reduce HTTP traffic and improve completion time on loopback? This exploratory pilot checks feasibility before a precision-targeted series. See the [report](../../benchmarks/reports/exp-004/windows-pilot/README.md) and [implementation](../../backends/typescript/exp-004/).

Use Node 24.22.1 and npm 11.19.1 in a fresh checkout. Output files use exclusive creation. Archive them before repeating.

~~~sh
cd backends/typescript/exp-004
npm ci
npm run check
npm run bench
node summary.mjs
npm run dx
node probe.mjs
node summary.mjs ../../../benchmarks/reports/exp-004/windows-pilot/pilot.json
~~~

## Design

Use openapi-typescript with openapi-fetch and compare with tRPC HTTP links. The isolated lock pins TypeScript 5.9.3 for both because the generator declares a 5.x peer. This keeps the parent toolchain unchanged. Node runs TypeScript directly. Both routes run in one Fastify application per trial with the same in-memory lookup and strict Zod output check. No database or React rendering. The EXP-001 seed and generated success type for GET /items/{id} are reused. Only this read is implemented. Local errors and the synthetic access rule are experiment-specific. No shared API changes or full EXP-001 conformance claim.

Require matching results for all accessible rows, ordered parallel reads, rejection of malformed IDs, missing and restricted records, and isolation of a denied read in a mixed batch. A fixed synthetic actor cannot access seed row two. This tests one object rule without login, identity verification or tenant isolation. Mock successful responses separately to check old consumer behavior. Bind only to loopback.

## Sampling

- Six rounds with alternating widths and reversed or rotated mode order. Each trial starts a fresh server child. One persistent driver cycles through accessible seed rows. Probe response bodies separately over 80 logical reads, then warm 400 and measure 1,600. Closed loop, one group in flight. Validate IDs, completion and HTTP counts. Any error aborts the run.
- In pilot.json each trial stores width, mode, zero-based round, group times in microseconds (us), wall duration (ms), HTTP count, probe bytes, server CPU delta in ms and final RSS in bytes. Use nearest-rank percentiles within each trial and medians across six trials. Include all trials. Environment and versions are embedded.
- dx.mjs runs one warmup, three baseline builds and four independent edits per client in temporary copies. Require clean baseline and a diagnostic in the caller or wrapper after each edit. Regenerate OpenAPI types each time. Measure separate CLI wall times including process launch. Bundle exported browser wrappers with esbuild, minify and gzip. Counts exclude generated code. No developer time estimates.
- probe.mjs samples 100 sequential default timers and measures JSON encoding and parsing of seed records with and without the single tRPC envelope. Two warmups and six alternating rounds of 100,000 operations per direction. These probes are independent of network timings.

## Added delay and bulk reads

[Windows delay study](../../benchmarks/reports/exp-004/windows-delay/README.md). Run from the same directory after npm ci and npm run check.

~~~sh
npm run latency
node latency-summary.mjs
node latency-summary.mjs ../../../benchmarks/reports/exp-004/windows-delay/latency.json
~~~

Hypothesis: when eight reads require two consecutive waves, one grouped request can save a full wait. With all eight in flight together, waits overlap and grouping may only save HTTP overhead. The local [POST /bulk contract](../../backends/typescript/exp-004/bulk.json) accepts one to eight UUIDs and returns one validated row or null per position. Denied and missing IDs are indistinguishable. Malformed arrays fail as a whole. Batch error formats differ between stacks. Timings only cover successful reads. The bulk route is opt-in and does not change EXP-001.

Each group reads eight seeded accessible rows in deterministic order. REST and tRPC issue eight simultaneous GETs (rest8, rpc8), or two sequential waves of four GETs (rest4, rpc4). The grouped clients send one REST POST (bulk) or a tRPC batch GET (batch). Each trial runs four warmup groups then sixteen measured groups, one group in flight. Compare all returned fields and positions after timing each group and require exact HTTP counts. Any failure aborts the run.

Use one fresh server per round, the same driver and delay process throughout, four rounds with reversed and rotated orders. Inject 1, 10, 50 or 100 ms once per HTTP request before calling fetch. A separate Node process checks deadlines with setImmediate while requests wait, avoiding coarse sleep timers. It consumes CPU and IPC adds jitter. Timings include client scheduling and local HTTP. This models a fixed round-trip cost without traffic shaping, packet loss, bandwidth limits, TLS, or real connection pooling constraints. The two-wave strategy explicitly waits for the slowest read in each wave.

The archive contains per-group elapsed microseconds (us) and per-request measured waits (waits) in microseconds. The summary checks the full grid, sample counts and minimum delays. Report pooled medians across 64 groups per cell, nearest-rank p95 and p99 and individual round medians. P99 equals the maximum here and is unsuitable for tail estimates. This pilot evaluates group completion time only. It does not estimate saturation throughput or process resource use.

## EXP-004C - PostgreSQL

Does combining SQL improve the time to fetch eight rows when HTTP batching is already enabled? Does the gap between parallel clients shrink with database work? [Results](../../benchmarks/reports/exp-004/windows-postgres/README.md).

From backends/typescript/exp-004 with Docker running and Node 24.22.1:

~~~sh
npm ci
npm run check
npm run postgres
node pg-summary.mjs
node pg-summary.mjs ../../../benchmarks/reports/exp-004/windows-postgres/pg-pilot.json
~~~

[Driver](../../backends/typescript/exp-004/pg-run.mjs) starts a disposable digest-pinned PostgreSQL 17 container with pg_stat_statements, random credentials and a dynamic loopback port. It loads the EXP-002 migration, synthetic seed and reader login, runs the existing SQL checks, and stops its own container on exit. Archive pg-pilot.json before repeating. The [local contract](../../backends/typescript/exp-004/postgres.json) uses integer IDs and EXP-002 rows independently of the UUID pilot.

One Fastify child serves both stacks. A shared node-postgres pool of eight connections executes one parameterized ANY query with one or eight keys. A fixed synthetic actor cannot read group 2. Denied and missing results return null in place. This models one access rule without authentication. All clients must preserve order, duplicates and nulls, match the reference payload, and reject zero. REST bulk also rejects empty and oversized lists. No shared API changes.

- rest8 and rpc8 send eight concurrent individual reads.
- restHttp and rpcHttp send one HTTP request with eight independent concurrent SQL reads.
- restFull and rpcFull send one HTTP request and combine keys into one SQL read. REST passes an explicit list. tRPC uses request-scoped DataLoader with caching disabled. Both tRPC batch cases use the default httpBatchLink scheduler. The REST bulk POST selects the SQL strategy via x-strategy.

Rotate the six modes through each position across six rounds. For every cell warm 12 groups then measure 64 deterministic groups of eight, one group in flight. Compare all fields after each group. Count HTTP calls in the driver and completed SQL calls in the server per trial. Reset PostgreSQL counters after conformance and check aggregate reader statements including warmups. Abort on disagreement. No artificial delay or explicit HTTP timeout. Reader statement timeout is three seconds.

Archive group microseconds, wall ms including assertions, summed driver call ms, server CPU delta and final RSS bytes per trial. Compute median group time, nearest-rank p95 and p99 and logical rows per wall second per trial, then take medians across six trials. Preserve all trials. This is exploratory evidence without a target confidence interval.
