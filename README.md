# ForgeBench

ForgeBench is a public engineering laboratory for evaluating languages, frameworks, architectures, and infrastructure through independent, reproducible experiments. The initial comparisons pair TypeScript and Rust using synthetic data and equivalent workloads. Each experiment asks a bounded question about guarantees, correctness, security, performance, concurrency, or development effort. Future comparisons can evaluate other languages, runtimes, and technologies.

Phase 0 established the laboratory. [EXP-001](experiments/exp-001/README.md) compares TypeScript and Rust implementations of the same HTTP API using a shared conformance suite and a CLI benchmark. The developer selects each experiment independently. See the [experiment catalog](experiments/README.md) and [roadmap](docs/roadmap.md).

## Repository guide

| Path | Purpose |
| --- | --- |
| `experiments` | Catalog and protocols for individual experiments |
| `apps/web`, `apps/desktop` | Future React laboratory dashboard and proposed Tauri desktop host |
| `backends/typescript`, `backends/rust` | Comparable implementations of selected experiments |
| `packages/contracts` | Shared behavioral specifications, conformance cases, and fixtures |
| `database` | Shared migrations and synthetic seeds for persistence experiments |
| `benchmarks` | CLI drivers, checks, raw results, and reports |
| `infra` | Local PostgreSQL configuration |
| `docs` | Requirements, architecture, experiment design, ADRs, and learning notes |

- [Requirements](docs/requirements.md) defines the experiment families, public repository rules, and parity criteria.
- [Architecture](docs/architecture.md) describes component boundaries, contract strategy, and open decisions.
- [Benchmark methodology](docs/methodology.md) describes proposed workloads, measurements, and evidence to keep.
- [Scope decision](docs/decisions/0001-domain-neutral-experiments.md) records why the repository is organized around experiments.

The future React dashboard can help explore experiments and compare results. Benchmark protocols will include commands that run from a terminal independently of the dashboard. Public fixtures and results must use synthetic data and exclude secrets and private information.

## Local PostgreSQL

Install Docker with the Compose plugin. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` to a local-only password. Run these commands from the repository root to validate the configuration, start PostgreSQL, and check its status.

```sh
docker compose --env-file .env -f infra/docker-compose.yml config --quiet
docker compose --env-file .env -f infra/docker-compose.yml up -d
docker compose --env-file .env -f infra/docker-compose.yml ps
```

PostgreSQL listens at `127.0.0.1:5432` by default. Set `POSTGRES_PORT` in `.env` if that port is in use. The configured user is the bootstrap administrator. Its initial password is applied when PostgreSQL initializes an empty data volume. To stop PostgreSQL and preserve the volume, run `docker compose --env-file .env -f infra/docker-compose.yml down`.

The [CI workflow](.github/workflows/ci.yml) validates repository structure and Compose, and runs the EXP-001 compiler, contract, conformance, and benchmark smoke checks.

## Working with agents

Read [AGENTS.md](AGENTS.md) first. Each project skill lives in `.agents/skills/<name>/SKILL.md`.

- [architecture-review](.agents/skills/architecture-review/SKILL.md) for architecture and ADRs.
- [benchmark-engineering](.agents/skills/benchmark-engineering/SKILL.md) for experiment design and interpretation.
- [security-review](.agents/skills/security-review/SKILL.md) for trust boundaries and negative tests.
- [rust-mentoring](.agents/skills/rust-mentoring/SKILL.md) for idiomatic Rust and comparisons with TypeScript.
