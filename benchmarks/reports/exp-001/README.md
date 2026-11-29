# EXP-001 verification and measurement status

The [experiment protocol](../../../experiments/exp-001/README.md) defines the hypotheses, workloads, and reproduction commands. The smoke check verifies the setup and preserves real observations from short trials. Its timing samples cannot support a performance comparison.

Controlled measurements are pending. The available Windows host runs both services and k6 over local loopback in separate processes. The sampler supports Linux process CPU and RSS. Both metrics are unavailable from the current Windows runs.
