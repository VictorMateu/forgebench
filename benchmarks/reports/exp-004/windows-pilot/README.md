# EXP-004 - Windows pilot, 2026-12-18

[Protocol and commands](../../../../experiments/exp-004/README.md). Base e19dc2c2af98b23cddf75f8bd3330a29632ac996 plus the EXP-004 working tree. Windows 10.0.22631, i5-13600KF, 20 logical processors, 32 GB RAM, Node 24.22.1, npm 11.19.1. Shared native host, default scheduling, no affinity or resource caps. See [raw trials and dependencies](pilot.json).

## Warm loopback reads

Medians of six trials per row. Latency is client time in ms until the entire group resolves. Rate counts logical reads per second. RSS is server memory at the end of the trial. Bytes are mean response body bytes per read excluding HTTP headers.

| Client | Width | p50 | p95 | p99 | Reads/s | Range | RSS MiB | Bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| REST | 1 | 0.19 | 0.26 | 0.34 | 5019 | 4223-7153 | 93.59 | 206.64 |
| tRPC | 1 | 0.39 | 0.54 | 0.74 | 2391 | 2209-2454 | 114.85 | 226.64 |
| REST | 8 | 0.48 | 0.93 | 2.37 | 14124 | 13258-14479 | 94.48 | 206.64 |
| tRPC | 8 | 1.71 | 2.64 | 4.87 | 4305 | 3967-4517 | 116.06 | 226.64 |
| tRPC batch | 8 | 15.50 | 15.94 | 16.24 | 561 | 544-591 | 96.81 | 227.76 |

48,000 measured reads in 39,600 HTTP requests completed without observed failures. No explicit timeout budget. Batching cut requests per trial from 1,600 to 200. The installed tRPC dataLoader schedules dispatch via setTimeout. A [separate probe](timers.json) gave 15.51 ms at rank 50, consistent with the batch delay. An [initial callback probe](initial-timers.json) gave 15.52 ms. Causality and behavior on other hosts remain open.

The [JSON microbenchmark](json-cost.json) gave median stringify/parse costs of 0.30/0.48 microseconds for plain rows and 0.37/0.69 for wrapped rows. That small difference alone cannot explain the HTTP gap. An initial instrumentation attempt aborted because Content-Length was absent on tRPC. The completed run measured bodies before warmup. No completed trial excluded.

## Contract changes and client footprint

[Raw compiler and bundle data](dx.json). Both wrappers caught four of four changes after refreshing types. Renaming name produced TS2339, changing quantity to string and expanding status produced TS2322, and requiring scope produced TS2741 for REST and TS2345 for tRPC. Old clients accepted all four mocked incompatible successful shapes (missing name, string quantity, unknown status, extra private field). The server output schema rejected each. Validate untrusted responses at the consuming boundary when independent deployments may drift.

| Client | Wrapper lines | Minified bytes | Gzip bytes | Type check ms (range) | Generation ms (range) |
| --- | ---: | ---: | ---: | ---: | ---: |
| REST | 12 | 6756 | 2680 | 523 (515-539) | 540 (524-545) |
| tRPC | 9 | 21358 | 7396 | 1120 (1012-1200) | None |

tRPC removes regeneration and pulls the router source into type checking. The REST generator reads the full EXP-001 document. The tRPC bundle includes both link modes. Tiny wrappers and three ordered builds cannot establish developer productivity or incremental editor latency.

## Limits and decision

Keep OpenAPI for shared HTTP boundaries. This pilot favors its client stack on this workload. It does not isolate a specification's cost. Client saturation, scheduling and server processing overlap. CPU deltas include zeros and are too coarse to rank. RSS is a snapshot, not peak memory. Only 200 groups per parallel trial make p99 unstable. No real network, writes, full authentication, independent migration to Rust or timed feature implementation was tested. Repeat with controlled RTT and timer resolution, sustained windows and a matched REST bulk endpoint before choosing batching.
