# ForgeBench

ForgeBench is a public engineering laboratory for evaluating languages, frameworks, architectures, and infrastructure. It uses synthetic data, equivalent workloads, and reproducible measurements to document trade-offs in correctness, security, and performance.

## Repository structure

| Path | Purpose |
| --- | --- |
| [`apps/web`](apps/web) and [`apps/desktop`](apps/desktop) | Web dashboard and desktop host |
| [`backends/typescript`](backends/typescript) and [`backends/rust`](backends/rust) | Comparable backend implementations |
| [`experiments`](experiments/README.md) | Catalog and protocols |
| [`packages/contracts`](packages/contracts) | Shared specifications, conformance cases, and fixtures |
| [`database`](database) | Shared migrations and synthetic seed data |
| [`benchmarks`](benchmarks) | Drivers, measurements, and reports |
| [`infra`](infra) | Local infrastructure configuration |
| [`docs`](docs) | Requirements, architecture, methodology, and decision records |
