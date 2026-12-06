# EXP-002 local PostgreSQL stress test

The [stress protocol](../../../../experiments/exp-002/stress.md) checks whether adding workers beyond the pool limit yields little extra throughput and increases tail latency, and whether performance recovers when the workload returns to eight workers.

- 60/60 successful trials; 4,608,000 measured queries and 25,344,000 returned rows. The seed and privilege checks and all 19 shared cases per client ran before the stress series.
- postgres (PostgreSQL) 17.12 (Debian 17.12-1.pgdg13+1), v24.22.1, rustc 1.100.1 (20ddd0171 2026-11-25), Docker 29.9.2 on 6.18.33.2-microsoft-standard-WSL2.
- Database CPUs 0-7; client CPUs 8-15. The PostgreSQL and client image config IDs are listed in [trial data](trials.json). Tool versions and locked dependencies match the [pilot](../local-pilot/README.md).
- Fixed pool cap of 16; three repetitions with 100 warmup and 3,000 measured queries per worker.

## Pressure ramp

Values are medians with observed minima and maxima in brackets. CPU columns use seconds per 1,000 queries. Client CPU covers measured queries. Database CPU covers startup, warmup, and measurement and is normalized by warmup plus measured queries.

| Workload | Workers | Client | Successful trials | Queries/s | p95 ms | p99 ms | Client CPU | PostgreSQL CPU |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| lookup | 8 | typescript | 3 | 28,270 [26,370, 29,910] | 0.5445 [0.5094, 0.5662] | 0.8105 [0.8086, 0.8442] | 0.0417 [0.0396, 0.0446] | 0.0405 [0.0347, 0.0444] |
| lookup | 8 | rust | 3 | 35,490 [34,810, 37,200] | 0.348 [0.3286, 0.3594] | 0.4623 [0.4603, 0.4854] | 0.1154 [0.1075, 0.12] | 0.0983 [0.0967, 0.1017] |
| lookup | 16 | typescript | 3 | 27,590 [26,890, 30,480] | 1.037 [0.9839, 1.093] | 1.459 [1.455, 1.572] | 0.04 [0.0367, 0.0404] | 0.0427 [0.0385, 0.048] |
| lookup | 16 | rust | 3 | 47,300 [46,430, 51,720] | 0.5326 [0.469, 0.5347] | 0.6837 [0.6052, 0.697] | 0.1113 [0.0979, 0.1125] | 0.0906 [0.0853, 0.0919] |
| lookup | 32 | typescript | 3 | 28,570 [28,080, 31,420] | 1.773 [1.737, 1.804] | 2.419 [2.401, 2.469] | 0.0368 [0.0335, 0.0375] | 0.0434 [0.0343, 0.0447] |
| lookup | 32 | rust | 3 | 47,890 [45,450, 48,270] | 0.9993 [0.9078, 1.008] | 1.557 [1.067, 1.568] | 0.1103 [0.1026, 0.1111] | 0.0888 [0.0862, 0.0926] |
| lookup | 64 | typescript | 3 | 29,800 [28,880, 32,330] | 3.095 [2.96, 3.144] | 3.908 [3.617, 4.112] | 0.0345 [0.0317, 0.0355] | 0.0399 [0.0329, 0.042] |
| lookup | 64 | rust | 3 | 47,250 [46,480, 51,400] | 1.67 [1.604, 1.74] | 1.93 [1.894, 2.046] | 0.1113 [0.0992, 0.114] | 0.089 [0.0827, 0.0906] |
| page | 8 | typescript | 3 | 22,060 [20,910, 24,440] | 0.6728 [0.627, 0.743] | 1.062 [0.9947, 1.213] | 0.0508 [0.0463, 0.0538] | 0.0858 [0.0706, 0.0918] |
| page | 8 | rust | 3 | 26,790 [26,260, 28,490] | 0.4494 [0.4224, 0.4708] | 0.5992 [0.5678, 0.6857] | 0.1383 [0.125, 0.1388] | 0.1543 [0.1462, 0.157] |
| page | 16 | typescript | 3 | 22,960 [22,010, 24,560] | 1.257 [1.203, 1.378] | 1.734 [1.664, 1.972] | 0.0467 [0.0433, 0.0488] | 0.0858 [0.0724, 0.092] |
| page | 16 | rust | 3 | 36,990 [34,730, 37,930] | 0.6372 [0.6222, 0.736] | 0.8268 [0.7682, 1.005] | 0.1225 [0.1183, 0.1283] | 0.1336 [0.133, 0.146] |
| page | 32 | typescript | 3 | 23,340 [20,990, 25,230] | 2.112 [2.111, 2.642] | 2.973 [2.635, 3.576] | 0.0448 [0.0414, 0.0495] | 0.0831 [0.0702, 0.0929] |
| page | 32 | rust | 3 | 33,320 [14,500, 38,500] | 1.369 [1.163, 5.791] | 1.674 [1.641, 20.59] | 0.1345 [0.1134, 0.2068] | 0.1511 [0.1309, 0.3355] |
| page | 64 | typescript | 3 | 23,270 [22,710, 25,350] | 3.79 [3.754, 3.997] | 4.683 [4.504, 4.944] | 0.044 [0.0403, 0.045] | 0.0823 [0.0689, 0.0849] |
| page | 64 | rust | 3 | 32,930 [14,320, 36,320] | 2.553 [2.417, 9.852] | 3.457 [2.951, 16.51] | 0.1377 [0.1222, 0.228] | 0.1512 [0.137, 0.3298] |

## Recovery at eight workers

Ratios compare each recovery trial against the eight-worker entry in the same workload, backend, and repetition. Values above 1 increase the named metric.

| Workload | Client | Pairs | Throughput ratio | p95 ratio |
| --- | --- | ---: | ---: | ---: |
| lookup | typescript | 3 | 1.032 [0.9498, 1.034] | 0.9952 [0.9498, 1.021] |
| lookup | rust | 3 | 1.021 [0.9843, 1.034] | 0.9758 [0.9445, 1.031] |
| page | typescript | 3 | 1.038 [0.974, 1.073] | 0.9448 [0.9194, 1.006] |
| page | rust | 3 | 0.919 [0.6802, 0.9265] | 1.146 [1.14, 1.924] |

Each stage started a fresh client process and pool. Recovery therefore describes observed low-load capacity after pressure, with the same PostgreSQL instance and a new pool.

## Observations

- lookup / typescript, 16 to 64 workers: median throughput changed by 8.0% and median p99 reached 2.68 times its value at pool capacity.
- lookup / rust, 16 to 64 workers: median throughput changed by -0.1% and median p99 reached 2.82 times its value at pool capacity.
- page / typescript, 16 to 64 workers: median throughput changed by 1.4% and median p99 reached 2.70 times its value at pool capacity.
- page / rust, 16 to 64 workers: median throughput changed by -11.0% and median p99 reached 4.18 times its value at pool capacity.

The ranges retain the slower repetitions. A wide range shows instability in this setup and cannot identify its cause without additional instrumentation.

This closed-loop stress test measures latency while workers wait for the bounded client pool. The shared PC and database constrain the observed results. The cgroup CPU window includes database background tasks and is wider than the timed client window. Use a fixed arrival rate to investigate overload or compare CPU at matched throughput.
