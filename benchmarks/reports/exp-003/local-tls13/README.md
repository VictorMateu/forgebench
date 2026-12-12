# EXP-003 local TLS 1.3 pilot

Both WebSocket implementations passed the five state-machine tests per language and the shared encrypted connection checks. The pilot recorded 900 live deliveries, 180 reconnects with replay, and 30 reconnects with snapshot. Every recorded transition matched the expected sequence and state.

## Environment

- Docker Desktop 29.9.2 with Linux WSL2 `6.18.33.2-microsoft-standard-WSL2`, Intel Core i5-13600KF, 20 visible logical CPUs. Both servers and the shared driver used one Linux container with external networking disconnected and communicated over loopback.
- Node v24.22.1, OpenSSL 3.5.9, and ws 8.23.1. Rust 1.100.1 release, Axum 0.8.9, rustls 0.23.48, and Tokio-rustls 0.26.6.
- TLS 1.3 with `TLS_AES_256_GCM_SHA384`, the same short-lived ECDSA P-256 certificate, and a client verifying the temporary CA and loopback identity. Each reconnection uses a fresh TLS connection and the client disables HTTP agent reuse.

## Measurements

| Measurement | Backend | Samples | p50 ms | p95 ms | p99 ms | Observed p95 range, ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Command to observer | typescript | 450 | 0.200 | 0.448 | 0.858 | 0.315–0.563 |
| Command to observer | rust | 450 | 0.174 | 0.347 | 0.630 | 0.296–0.354 |
| Reconnect with replay | typescript | 90 | 2.599 | 5.128 | 8.079 | 4.947–5.323 |
| Reconnect with replay | rust | 90 | 1.991 | 3.981 | 5.121 | 3.599–4.086 |
| Reconnect with snapshot | typescript | 15 | 3.083 | 3.927 | 3.927 | 3.523–4.336 |
| Reconnect with snapshot | rust | 15 | 2.646 | 3.196 | 3.196 | 2.989–3.976 |

Percentiles are medians of the three per-trial percentiles. [Per-trial results](trials.json) preserve the exact measurements and configuration. See the [experiment protocol](../../../../experiments/exp-003/README.md) for reproduction.

Both stacks delivered live updates with sub-millisecond median p95 in this pilot. Reconnection adds TLS and application recovery time. The observed replay p95 ranges favor Rust in this local run. The snapshot sample contains five observations per trial, so its p95 and p99 both evaluate to the trial maximum and should be treated as exploratory.

The test focuses on two successively driven clients and small messages. It shares CPU and network resources with its driver and does not estimate capacity under load, performance over the internet, or the cost of encryption in isolation. Wider concurrency and impaired-network scenarios would test slow consumers, intermittent links, and recovery latency more broadly.
