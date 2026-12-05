# Reproduce the fixed-rate CPU pilot

Use the Docker image and source commit from the [local affinity pilot](../local-affinity-8e39c8c/reproduce.md). Run from this directory. The Linux guest needs access to the CPU ranges used in the example, or equivalent disjoint ranges for both processes.

```sh
docker create --name forgebench-fixed-rate --network none --memory 8g --memory-swap 8g \
  forgebench-exp001-affinity taskset -c 0-7 node /affinity-pilot.mjs 0-7 8-15 fixed-rate
docker cp ../local-affinity-8e39c8c/affinity-pilot.mjs forgebench-fixed-rate:/affinity-pilot.mjs
docker cp ../local-affinity-8e39c8c/window-k6.js forgebench-fixed-rate:/window-k6.js
docker cp fixed-rate-k6.js forgebench-fixed-rate:/fixed-rate-k6.js
docker start -a forgebench-fixed-rate
docker cp forgebench-fixed-rate:/evidence ./session-fixed-rate-local
docker logs --timestamps forgebench-fixed-rate > ./session-fixed-rate-local/execution.log 2>&1
mkdir report-output
node ../local-affinity-8e39c8c/analyze.mjs ./session-fixed-rate-local ./report-output
```

k6 uses a constant-arrival-rate executor and 512 preallocated virtual users for a single request per iteration. The pilot requires zero dropped iterations or unexpected outcomes, a per-phase request count within 0.1% of the target, and a count difference within 0.1% of the target inside each measured pair. It retains the full k6 aggregate summary and CPU counters per trial.

The [calibration attempts](calibration.json) led to a larger reserve of virtual users and the final 1,000 and 2,000 requests/s targets. k6 dropped iterations at 5,000 and 12,000 requests/s even with 512 virtual users on this PC. If scheduling or CPU sampling invalidates a trial during measurement, the harness retains the attempt and reruns the complete pair, up to three attempts. Calibration observations were recorded before the accepted matrix and are excluded from paired aggregates.
