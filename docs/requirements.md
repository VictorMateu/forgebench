# Requirements

ForgeBench evaluates engineering trade-offs in independent experiments. Each experiment addresses a bounded question, uses a generic model and synthetic data, and documents how to reproduce its evidence. The public scope is laboratory work. Product prototypes, commercial specifications, business workflows, and product-specific interfaces are outside that scope.

## Experiment families

| Family | Candidate questions and workloads |
| --- | --- |
| Types and correctness | Compare type safety and compile-time guarantees. Evaluate runtime validation, domain invariants, error handling, and serialization and deserialization with synthetic records and malformed inputs. |
| HTTP and persistence | Measure HTTP API performance and database access using fixed payloads, generated records, and equivalent queries and data volumes. |
| Identity and isolation | Evaluate authentication, authorization, and multi-tenant data isolation with synthetic identities, permissions, and protected records. |
| Concurrent execution | Compare concurrency and parallelism with bounded job queues, independent tasks, and contention scenarios. Test state machines with explicit valid and invalid transitions. |
| Real-time systems | Study WebSocket communication, state synchronization, event ordering and consistency, and reconnection and recovery using versioned synthetic records. |
| Randomness | Evaluate secure random number generation using vetted implementations. Check output invariants and integration separately from performance measurements. |
| Graphics and desktop | Measure 2D rendering and graphical performance with generated scenes. Evaluate desktop application frameworks using a small instrumented laboratory UI. |
| File processing | Compare bounded parsing or transformation of generated files, including malformed and oversized inputs. |
| AI and MCP | Evaluate AI and Model Context Protocol (MCP) integration with synthetic inputs and explicitly scoped tools. |
| Infrastructure | Compare deployment configurations, startup behavior, and resource consumption in documented environments. |

The first comparison is TypeScript versus Rust. Subsequent comparisons may select different tools or languages according to the question. The [experiment catalog](../experiments/README.md) records concrete protocols as they are proposed.

## Correctness and comparison

- Define expected behavior, inputs, output equivalence, error cases, and acceptance criteria for each experiment. Select fixtures, contracts, and workloads shared by the implementations being compared.
- Reuse one conformance suite for the shared behavior. Cover success, invalid inputs, boundaries, and relevant failure cases. Add authorization, ordering, concurrency, and recovery cases where the behavior includes them.
- Evaluate compile-time guarantees using language-specific compiler cases and report what each compiler rejects. Evaluate runtime boundaries with shared inputs and observable outputs. For nondeterministic behavior, compare stated invariants or use a controlled test source where appropriate.
- Document commands that run from a clean checkout, the environment and tool versions, and limitations. For measured experiments, preserve raw evidence and follow the [benchmark methodology](methodology.md).

## Security and public artifacts

- Validate untrusted inputs at the relevant boundary. Derive identity from verified credentials and enforce tenant and object permissions on the server wherever protected resources are in scope.
- Exercise negative authorization with at least two synthetic tenants when evaluating isolation. Check restricted responses, subscriptions, events, and recovery data where applicable. A denied request must leave protected state unchanged.
- Use parameterized SQL, least-privilege credentials, and vetted cryptographic primitives. Document resource limits and retry behavior when experiments accept files, messages, or commands.
- Use synthetic datasets and publish artifacts free of secrets, private information, and proprietary specifications. Document limitations and report only measurements that were collected.

## Future laboratory dashboard

The shared React dashboard may list experiments, select comparable backends, configure supported inputs, and provide interactive demonstrations. It may display benchmarks, compare results, show environment metadata, and link to the protocol and methodology for each experiment. Benchmark execution must remain reproducible from the CLI. Web interactions must use bounded, experiment-specific interfaces. Arbitrary shell command execution is outside the web interface's scope.

Dashboard implementation is deferred. See the [architecture](architecture.md) for the proposed boundaries and the [roadmap](roadmap.md) for approval gates.
