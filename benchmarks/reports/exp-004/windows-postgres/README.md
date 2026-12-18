# EXP-004C - PostgreSQL pilot, 2026-12-18

[Protocol and reproduction](../../../../experiments/exp-004/README.md#exp-004c---postgresql) | [Raw trials](pg-pilot.json) | [Round medians and resource samples](summary.txt)

Base e19dc2c2af98b23cddf75f8bd3330a29632ac996 plus EXP-004 working tree. Windows 10.0.22631, i5-13600KF, 20 logical processors, shared host, Node 24.22.1, npm 11.19.1, Docker 29.9.2, PostgreSQL 17.12. Default scheduling and Docker Desktop resources, no experiment-specific affinity or limits. See archived versions and image digest.

## Results

All six paths returned identical rows. The EXP-002 fixture and reader permission checks passed. Across 36 measured trials, 2,304 groups returned 18,432 records in 7,680 HTTP requests with 13,056 successful application SQL calls. PostgreSQL independently counted 15,504 matching statements in aggregate including 2,448 warmup statements. No measured errors or excluded trials.

Medians of six trial statistics. Times in ms for one group of eight. Range spans the six trial medians.

| Client | HTTP / SQL | p50 | Range | p95 | p99 | Rows/s |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| REST parallel | 8 / 8 | 3.926 | 2.938-5.960 | 6.499 | 8.642 | 1964 |
| tRPC parallel | 8 / 8 | 4.329 | 3.813-5.723 | 7.374 | 9.687 | 1735 |
| REST HTTP bulk | 1 / 8 | 3.159 | 2.358-3.574 | 4.684 | 5.223 | 2467 |
| tRPC HTTP batch | 1 / 8 | 15.052 | 14.438-15.266 | 17.465 | 18.298 | 586 |
| REST bulk SQL | 1 / 1 | 2.620 | 1.718-3.704 | 4.351 | 4.955 | 2854 |
| tRPC batch + DataLoader | 1 / 1 | 15.148 | 14.383-15.315 | 17.240 | 18.593 | 584 |

REST bulk SQL had the lowest median. Moving from eight queries to one at constant HTTP count reduced REST median time by 17% and helped in four of six rounds. The equivalent tRPC change reduced query count by 87.5% with no clear group latency improvement. Summed driver wait per group dropped from 14.72 to 1.47 ms for REST and from 17.11 to 1.55 ms for tRPC. These durations overlap across concurrent calls and include pool and network time. They cannot be treated as database CPU or subtracted from group latency.

Parallel tRPC had a 10% higher median than parallel REST, with substantial overlap and two rounds favoring tRPC. The relative gap is smaller than in the in-memory pilot. Different records, validation, run lengths and host conditions prevent attributing the difference solely to PostgreSQL. The batch timings are consistent with [earlier timer observations](../windows-pilot/README.md). No direct dispatch tracing was performed. An explicit multi-ID tRPC procedure using httpLink would help separate scheduler overhead from database work.

This is a low-concurrency warm read pilot. Windows CPU deltas often rounded to zero. RSS is a snapshot of a shared server. Short trials make p99 the maximum. No claims about heavy traffic, production networking, cold data or other operating systems.
