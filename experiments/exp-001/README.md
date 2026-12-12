# EXP-001 — HTTP API & Runtime Validation

## Study design

The [experiment metadata](experiment.json) records the research question. The comparison covers Node.js/Fastify/Zod and Rust/Axum/Tokio/Serde.

| Dimension | Protocol |
| --- | --- |
| Hypotheses | Both APIs can satisfy the same observable contract. Compiler checks will reject different classes of invalid programs. The effect of the two stacks on latency, throughput, and resource consumption may depend on the workload and concurrency. |
| Independent variables | Backend stack, operation, concurrent connections. |
| Dependent variables | Conformance outcomes, examples rejected by each compiler or validator, HTTP throughput and latency (p50/p95/p99), unexpected response and transport error rates, startup time, CPU and RSS where supported, and qualitative implementation observations. |
| Controlled variables | Synthetic seed, request bytes, duration, warmup, connections and keep-alive, body limit, release configuration, logging, process count, machine, operating system, and sampling procedure. |
| Unit of comparison | One backend process and one CLI load-generator process, with an identical initial state and configuration for each pair of runs. |
| Acceptance | Both backends pass the same contracts and conformance suite. Type demonstrations have reproducible valid and rejected cases. The CLI produces per-run evidence for both backends and can render it as Markdown. |

## Workloads

| ID | Operation | Expected status |
| --- | --- | --- |
| health | Read a fixed health response. | 200 |
| collection | Serialize a page of up to 100 seeded items. | 200 |
| lookup | Read one stable seeded ID. | 200 |
| valid-input | Submit a valid PATCH for a known absent UUID to exercise parsing and validation before lookup. | 404 |
| invalid-input | Submit a negative quantity for an existing item. | 400 |
| write | Apply a valid PATCH repeatedly to a fixed existing item. The write contends for shared state without growing the dataset. | 200 |

The concurrency grid is 1, 10, 50, 100, and 250 k6 virtual users. Each virtual user issues one request at a time and may reuse its connection. Start a fresh service for each warmup and measurement pair. Use the same operation in both phases and reset state before the next trial. Alternate backend order across repeated trials. Confirm conformance before running loads. Keep unexpected status codes, transport errors, and timeouts distinguishable from expected 400/404 responses. Observe driver CPU and throughput for signs of saturation. Follow the [repository methodology](../../docs/methodology.md).

## Threats to validity

The HTTP result reflects the selected frameworks, compilers, allocators, synchronization, stores, serializers, and runtimes together. Loopback eliminates external network variability while keeping local kernel and client effects. An in-memory fixture omits database behavior and the fixed write workload concentrates contention on one record. Warmup affects runtime optimization and caches. A separate load-generator process on the same host can still compete for CPU and memory. Repetitions and alternating order reduce some drift. Record limitations and absent metrics instead of imputing them. Developer experience observations are qualitative unless effort is measured directly.

The services are for local synthetic experiments. Authentication, authorization, TLS termination, and production exposure are outside the experiment scope.

## Contract and implementations

[OpenAPI 3.1](../../packages/contracts/exp-001/openapi.json) defines the endpoints, Item schema, pagination, and errors. Both services use the [same seed](../../packages/contracts/exp-001/seed.json). The transport enforces a 4 KiB body limit, with the exact limit accepted. The shared suite checks observable behavior and validates structured responses against the contract. Application logic checks invariants over the merged state during a partial update.

- [TypeScript](../../backends/typescript/src/app.ts) validates the request with Zod. Its synchronous store updates in one event-loop turn without yielding between read and write.
- [Rust](../../backends/rust/src/http.rs) uses Axum and Tokio. Serde deserializes into structs, a closed status enum, and a quantity newtype. Explicit validation checks content and invariants. A [mutex](../../backends/rust/src/store.rs) guards store updates.
- [ADR 0002](../../docs/decisions/0002-exp-001-http-validation.md) documents the choices behind the contract, validators, in-memory state, and benchmark tool.

Local processes can still modify the loopback service's synthetic dataset. Valid create requests can grow the in-memory store, and the per-request byte limit leaves aggregate resource use unbounded. Benchmark writes update one seeded Item to keep the dataset size fixed.

Inputs with duplicate JSON member names and malformed HTTP request targets are outside the shared contract. Framework-level handling of such inputs may differ.

## Reproduce from a clean checkout

Install Node.js from [.node-version](../../.node-version), npm, Rust through rustup, and [k6 v2.4.0](https://github.com/grafana/k6/releases/tag/v2.4.0). Verify k6 against the release checksums. Put it on `PATH` or set `K6_BIN` to its executable path. The [Rust toolchain file](../../backends/rust/rust-toolchain.toml) pins the compiler, Clippy, and rustfmt. On Windows, install the linker for your Rust host target. Framework and validator versions are pinned in [package.json](../../backends/typescript/package.json) and [Cargo.toml](../../backends/rust/Cargo.toml), with transitive versions pinned by lockfiles. See the [Fastify LTS policy](https://fastify.dev/docs/latest/Reference/LTS/), [Zod requirements](https://zod.dev/), and [Axum crate metadata](https://docs.rs/crate/axum/0.8.9) for compatibility.

Run from the repository root.

```sh
npm --prefix backends/typescript ci
npm --prefix backends/typescript run build
npm --prefix experiments/exp-001 ci
npm --prefix experiments/exp-001 run contract
```

Run from `backends/rust`.

```sh
cargo build --locked --release
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo check --locked
cargo test --locked
```

Run the remaining checks from the repository root. The verifier launches each backend with a fresh fixture and an ephemeral port. To test a manually started fresh backend, set `BASE_URL` and run `npm --prefix experiments/exp-001 run conformance`.

```sh
npm --prefix backends/typescript run format
npm --prefix backends/typescript run lint
npm --prefix backends/typescript run typecheck
npm --prefix backends/typescript run types
npm --prefix backends/typescript test
npm --prefix experiments/exp-001 run verify
```

To start a service manually, use `npm --prefix backends/typescript start` from the root, or `cargo run --locked --release` from `backends/rust`. Both default to `127.0.0.1:3000`. Set `HOST` or `PORT` to override the defaults and use Ctrl+C for graceful shutdown.

### Benchmark and report

Run from the repository root after building both services. The smoke check exercises all workloads with two virtual users, four warmup iterations, and eight recorded requests per run. For controlled trials rebuild from a clean commit on an idle host. Hold CPU and memory limits and logging settings fixed across runs. Remove inherited runtime overrides such as `NODE_OPTIONS` or `TOKIO_WORKER_THREADS`. The defaults are three repetitions, five seconds of warmup, and fifteen seconds of measurement. Use comma-separated `--workload` and `--connections` to select part of the grid.

```sh
npm --prefix experiments/exp-001 run bench -- --smoke
npm --prefix experiments/exp-001 run bench -- --connections 1,10,50,100,250 --warmup 5 --duration 15 --repeat 3
npm --prefix experiments/exp-001 run --silent report -- /path/to/session-directory
```

The report exits nonzero for missing or failed runs, retaining the diagnostic table. Duplicate or unexpected grid entries and invalid success metrics stop generation.

The runner prints the output directory, which defaults to `benchmarks/reports/exp-001/session-<uuid>/`. Use `--out <directory>` to choose a parent directory. Session JSON records the commit, tool and dependency versions, host characteristics, and workload grid. Each run has a UUID, timestamp, request and seed metadata, aggregates, failures, limitations, and references to gzip NDJSON samples and the k6 summary. Failed trials retain partial evidence where available. Generated session directories are ignored by Git. Keep each session directory together and review artifacts before sharing.

Startup measures spawn through the first successful local health probe. Filesystem caches may be warm. Request latency is client-observed k6 HTTP duration. The request rate counts attempted requests, and runs with unexpected statuses or transport errors are marked failed. Linux samples backend and driver CPU time and RSS via `/proc` at one-second intervals. Mean CPU cores divide the CPU time delta by wall time between valid samples. Peak RSS is the largest sampled resident set. Short runs may lack enough samples. Other hosts report CPU and RSS as unavailable. Compare repetitions at matching settings and check driver saturation before interpreting differences.

See the [execution report](../../benchmarks/reports/exp-001/README.md) for verification and measurement status.

## Type guarantees and Rust learning notes

Run `npm --prefix backends/typescript run types` and, from `backends/rust`, `cargo test --locked --doc`. The [TypeScript examples](../../backends/typescript/types/examples.ts) use `@ts-expect-error` so the check fails if an expected diagnostic disappears. The [Rust examples](../../backends/rust/types/guarantees.md) include positive doctests and `compile_fail` cases. The normal application builds exclude intentionally invalid snippets.

TypeScript checks discriminated unions and nullability at compile time. JavaScript receives data without those guarantees, so Zod validates the boundary and domain logic enforces relationships between fields. Rust's `Option` expresses possible absence, while the PATCH enum distinguishes omission from an explicit null. Serde's `Deserialize` trait defines how external data becomes Rust values. A typed value still needs cross-field and state-dependent validation.

The Rust store shares ownership with `Arc`. Cloning an `Arc<Item>` keeps the immutable item alive for serialization after the mutex guard releases. The update replaces the snapshot under a short synchronous lock, with no `.await` inside the critical section. This lets Tokio tasks serve requests concurrently while state transitions remain atomic. The lock can still become a point of contention. `Result` and `?` propagate recoverable failures into the API's error mapping. The [Rust Book](https://doc.rust-lang.org/book/) covers ownership, enums, error handling, and shared-state concurrency.

These are observations about code and compiler behavior. Implementation effort and productivity were unmeasured.
