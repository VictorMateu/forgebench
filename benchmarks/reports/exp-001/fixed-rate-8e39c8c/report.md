# EXP-001 fixed-rate CPU pilot

This follow-up compares backend CPU cost at matched offered and completed HTTP rates.

- Source commit: 8e39c8c085835c037f1ffef18de37f45151bb1df
- Linux guest: 6.18.33.2-microsoft-standard-WSL2 on 13th Gen Intel(R) Core(TM) i5-13600KF
- Guest CPU affinity: backend 0-7; k6 8-15.
- Both backends passed all nine shared conformance cases. All 36 trials completed without unexpected HTTP statuses, transport errors, timeouts, or dropped iterations across 810,040 measured requests.
- Maximum phase-marker delivery delay before starting the CPU snapshot: 1 ms.

Each trial started a fresh backend. k6 scheduled the same arrival rate for each backend for five seconds of warmup and 15 seconds of measurement. Backend order alternated by repetition. Each pair differed by at most 0.1% of its target count and the process CPU counters were sampled around the measurement window.

| Workload | Target req/s | TS / Rust req/s | Rust/TS req/s | TS / Rust p95 ms | Rust/TS p95 | TS / Rust CPU s per 1,000 requests | Rust/TS CPU |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| health | 1000 | 999.9 / 999.9 | 1 [0.9999, 1] | 0.5243 / 0.3794 | 0.7079 [0.6868, 0.7237] | 0.1687 / 0.09466 | 0.551 [0.5465, 0.5613] |
| health | 2000 | 2000 / 2000 | 0.9999 [0.9999, 1] | 0.5249 / 0.3684 | 0.6942 [0.6854, 0.732] | 0.101 / 0.082 | 0.8119 [0.7943, 0.8541] |
| collection | 1000 | 999.9 / 1000 | 1 [0.9999, 1] | 0.6079 / 0.4041 | 0.6673 [0.6573, 0.6842] | 0.2013 / 0.1113 | 0.5567 [0.5497, 0.57] |
| collection | 2000 | 2000 / 2000 | 1 [0.9999, 1] | 0.6038 / 0.4101 | 0.6835 [0.6375, 0.7772] | 0.1277 / 0.1003 | 0.7859 [0.7731, 0.8922] |
| write | 1000 | 999.9 / 999.9 | 1 [0.9998, 1] | 0.7044 / 0.3982 | 0.5625 [0.5474, 0.6083] | 0.2247 / 0.134 | 0.5895 [0.5875, 0.6149] |
| write | 2000 | 2000 / 2000 | 1 [0.9999, 1] | 0.6703 / 0.4145 | 0.6262 [0.6143, 0.6295] | 0.144 / 0.117 | 0.7986 [0.7928, 0.8125] |

Ratios are medians of the matched ratios. Brackets give the observed minimum and maximum across the three repetitions. The p95 and other latency measures are client-observed and recorded per trial.

Both CPU sets share the WSL2 host, memory subsystem, kernel, and loopback interface. k6 used summary output only. These observations apply to the selected rates and do not estimate either stack's maximum capacity.

See [trial data](trials.json) for exact metrics and k6 summaries, including p50 and p99, and [reproduction instructions](reproduce.md) for the pilot configuration.
