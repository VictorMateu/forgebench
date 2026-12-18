# EXP-004 - Added delay on Windows, 2026-12-18

[Protocol and reproduction](../../../../experiments/exp-004/README.md#added-delay-and-bulk-reads) | [Raw samples](latency.json) | [Round medians and percentiles](summary.txt)

Base e19dc2c2af98b23cddf75f8bd3330a29632ac996 plus EXP-004 working tree. Node 24.22.1, npm 11.19.1, Windows 10.0.22631, i5-13600KF, 20 logical processors, shared host. Versions in the archive and package lock. The 96 measured trials completed 1,536 groups, 12,288 logical reads and 8,704 HTTP requests. All results matched the expected rows in order. No failures or exclusions. No explicit timeout or resource limits.

## Median time to receive eight rows (ms)

| Added target | REST parallel | REST bulk | tRPC parallel | tRPC batch | REST two waves | tRPC two waves |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2.815 | 2.102 | 3.873 | 15.447 | 4.215 | 5.819 |
| 10 | 11.816 | 11.277 | 12.810 | 15.509 | 22.438 | 24.126 |
| 50 | 51.801 | 51.269 | 52.986 | 62.131 | 102.641 | 104.186 |
| 100 | 101.795 | 101.305 | 103.486 | 108.839 | 202.591 | 204.687 |

The median measured waits across requests were 1.550, 10.651, 50.656 and 100.646 ms respectively. The delay process adds material overhead at the smallest target. Scheduling and IPC work scale with HTTP count. Sub-millisecond differences may reflect this instrumentation.

## Interpretation

- One grouped request replaces eight HTTP requests. Against eight concurrent GETs, REST bulk saved 0.49 to 0.71 ms at the displayed precision. Default tRPC batching took longer than concurrent tRPC GETs at every target.
- Against two waves, REST bulk was faster at all four targets. tRPC batching was slower at 1 ms and faster at 10, 50 and 100 ms. The same direction held in each round. The exact crossover remains unknown. At 100 ms batching reduced tRPC group time by 46.8% relative to two waves.
- The previous Windows timer probe suggests dispatch scheduling can matter. The batch times here include both dispatch and the injected wait. Do not add a constant 15 ms to predict them. This is a fixed-delay simulation on loopback. Browser transport, CPU contention, real networks and databases could change the ordering.

Prefer a bounded bulk operation when the caller already knows the IDs and would otherwise wait for another wave. For independent concurrent calls, weigh the request reduction against dispatch latency and implementation cost. Validate with a real browser and controlled network before production adoption.
