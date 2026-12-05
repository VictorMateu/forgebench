# EXP-001 local CPU affinity pilot

The pilot checked whether the earlier throughput and latency pattern held when k6 and the backend ran on disjoint guest CPU sets. It also measured backend CPU time per 1,000 requests around the HTTP window.

- Source commit: 8e39c8c085835c037f1ffef18de37f45151bb1df
- Linux guest: 6.18.33.2-microsoft-standard-WSL2 on 13th Gen Intel(R) Core(TM) i5-13600KF
- Guest CPU affinity: backend 0-7; k6 8-15.
- Both backends passed the nine shared HTTP conformance cases. All 36 trials completed with zero unexpected responses or transport errors across 31,456,104 measured requests.
- Maximum measured delay between k6 emitting a phase marker and the sampler beginning a CPU snapshot: 1 ms.

Every trial used a fresh backend, five seconds of warmup, and 15 seconds of HTTP load. Each workload and concurrency combination had three matched pairs, alternating backend order by repetition. The k6 summaries and Linux process CPU counters are retained per trial. k6 did not stream individual HTTP points to disk in this pilot.

| Workload | VUs | TS / Rust req/s | Rust/TS req/s | TS / Rust p95 ms | Rust/TS p95 | TS / Rust CPU s per 1,000 requests | Rust/TS CPU |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| health | 10 | 48210 / 62830 | 1.303 [0.9302, 1.375] | 0.436 / 0.2568 | 0.5931 [0.589, 0.8778] | 0.01782 / 0.02333 | 1.309 [1.121, 1.789] |
| health | 100 | 78370 / 117000 | 1.652 [1.492, 1.847] | 2.931 / 2.448 | 0.835 [0.6838, 0.8558] | 0.01278 / 0.01924 | 1.505 [0.9947, 1.969] |
| collection | 10 | 26180 / 50050 | 1.912 [1.597, 2.165] | 0.8318 / 0.304 | 0.3655 [0.2641, 0.567] | 0.03814 / 0.04065 | 1.066 [0.8691, 1.303] |
| collection | 100 | 22110 / 78240 | 2.707 [2.237, 3.58] | 7.874 / 3.565 | 0.6673 [0.4528, 0.8526] | 0.04564 / 0.04001 | 0.8924 [0.8258, 1.39] |
| write | 10 | 25610 / 47800 | 1.866 [1.385, 2.116] | 0.8825 / 0.3359 | 0.3807 [0.3458, 0.5329] | 0.03842 / 0.03969 | 1.033 [0.861, 1.432] |
| write | 100 | 29190 / 79670 | 2.793 [2.532, 3.284] | 6.342 / 3.595 | 0.5208 [0.4569, 0.6167] | 0.03473 / 0.02987 | 0.9162 [0.7167, 1.159] |

Ratios are medians of the matched ratios. Brackets give the observed minimum and maximum across the three repetitions. The p95 and other latency measures are client-observed and recorded per trial.

Guest CPU affinity separates where the processes may run. Both groups still share the WSL2 host, memory subsystem, kernel, and loopback interface. Affinity and k6 output changed together relative to the original series, so the pilot measures the behavior of this configuration as a whole.

See [trial data](trials.json) for exact metrics and k6 summaries, including p50 and p99, and [reproduction instructions](reproduce.md) for the pilot configuration.
