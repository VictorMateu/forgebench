# ForgeBench

ForgeBench is a reproducible engineering laboratory for evaluating technology choices. Its first case study is a multiplayer virtual tabletop (VTT) for tabletop RPG campaigns. The comparison asks how equivalent TypeScript and Rust backends differ in correctness, security, performance, and development effort.

Phase 0 defines the scope and experimental design. Application code, API schemas, database migrations, and benchmark results are pending. The [roadmap](docs/roadmap.md) describes the proposed first milestone and its approval gate.

## Repository guide

| Path | Purpose |
| --- | --- |
| `apps/web`, `apps/desktop` | Shared React client and proposed Tauri desktop host |
| `backends/typescript`, `backends/rust` | Interchangeable backend implementations |
| `packages/contracts` | Shared HTTP and WebSocket specifications and test fixtures |
| `database` | Common migrations and deterministic seed data |
| `benchmarks` | HTTP, real-time and authorization checks, raw results and reports |
| `infra` | Local PostgreSQL configuration |
| `docs` | Requirements, architecture, experiment design, ADRs, and learning notes |

- [Requirements](docs/requirements.md) defines product scope, security requirements, and parity criteria.
- [Architecture](docs/architecture.md) describes component boundaries, contract strategy, and open decisions.
- [Benchmark methodology](docs/methodology.md) describes proposed workloads, measurements, and evidence to keep.
- [ADR template](docs/decisions/0000-template.md) records a decision and the evidence behind it.

## Local PostgreSQL

Install Docker with the Compose plugin. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` to a local-only password. Run these commands from the repository root to validate the configuration, start PostgreSQL, and check its status.

```sh
docker compose --env-file .env -f infra/docker-compose.yml config --quiet
docker compose --env-file .env -f infra/docker-compose.yml up -d
docker compose --env-file .env -f infra/docker-compose.yml ps
```

PostgreSQL listens at `127.0.0.1:5432` by default. Set `POSTGRES_PORT` in `.env` if that port is in use. The configured user is the bootstrap administrator. Its initial password is applied when PostgreSQL initializes an empty data volume. To stop PostgreSQL and preserve the volume, run `docker compose --env-file .env -f infra/docker-compose.yml down`.

The [CI workflow](.github/workflows/ci.yml) checks the required repository paths and validates the Compose configuration.

## Working with agents

Read [AGENTS.md](AGENTS.md) first. Each project skill lives in `.agents/skills/<name>/SKILL.md`.

- [architecture-review](.agents/skills/architecture-review/SKILL.md) for architecture and ADRs.
- [benchmark-engineering](.agents/skills/benchmark-engineering/SKILL.md) for experiment design and interpretation.
- [security-review](.agents/skills/security-review/SKILL.md) for trust boundaries and negative tests.
- [rust-mentoring](.agents/skills/rust-mentoring/SKILL.md) for idiomatic Rust and comparisons with TypeScript.
