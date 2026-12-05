# Reproduce the local CPU affinity pilot

The pilot used the two release backends and shared k6 workload from source commit `8e39c8c085835c037f1ffef18de37f45151bb1df`. The original image config ID was `sha256:bfe02f9b84edc3905b6d000cc57d445abbb10fbfa3a822708ca43be2583e4ee1`.

To build an equivalent image, use the [Dockerfile](Dockerfile) in an otherwise empty build directory. From a detached checkout of the source commit, run `git bundle create /path/to/build/source.bundle HEAD`. Put the Dockerfile beside the bundle and build from that directory.

```sh
docker build --build-arg RUST_BASE=rust:1.100.1-bookworm@sha256:49b7b30d7c9511319995d1d5f6ad7a1859588064d6d8cb67dac487c548d71d86 -t forgebench-exp001-affinity .
```

Run from this report directory. Select disjoint CPU ranges available inside the Linux guest. The example uses the measured configuration.

```sh
docker create --name forgebench-affinity --network none --memory 8g --memory-swap 8g \
  forgebench-exp001-affinity taskset -c 0-7 node /affinity-pilot.mjs 0-7 8-15
docker cp affinity-pilot.mjs forgebench-affinity:/affinity-pilot.mjs
docker cp window-k6.js forgebench-affinity:/window-k6.js
docker start -a forgebench-affinity
docker cp forgebench-affinity:/evidence ./session-affinity-local
docker logs --timestamps forgebench-affinity > ./session-affinity-local/execution.log 2>&1
mkdir report-output
node analyze.mjs ./session-affinity-local ./report-output
```

The harness verifies the CPU masks, runs the shared conformance tests, and alternates backend order. Each trial preserves separate k6 warmup and measurement summaries and two `/proc/<pid>/stat` CPU snapshots. The sampler reads the snapshots after receiving k6 phase markers from setup and teardown. CPU seconds use Linux process user and system ticks, and CPU seconds per 1,000 requests divide that difference by the measured k6 request count. Both k6 and the application use loopback without published ports.
