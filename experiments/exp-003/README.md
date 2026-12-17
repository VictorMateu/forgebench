# EXP-003 — WebSocket ordering and recovery

## Question

Can equivalent TypeScript and Rust servers keep two connected clients consistent when a player disconnects, misses updates, and rejoins? Measure command-to-observer latency and time to recover a consistent state after correctness is established.

## Model

A single in-memory room starts with one piece at coordinate zero, zero on an eight-by-eight grid. The server owns the position and a monotonically increasing unsigned 32-bit sequence. Alice may move the piece. Bob may observe. An outsider has neither permission. The identities are synthetic fixtures and the transport must derive the actor from an authenticated session.

The state machine and event order are per room. A single owner serializes move, join, and recovery operations, including the boundary between replay and delivery of live events. The TypeScript domain applies each operation synchronously. In Rust, a move needs exclusive access through `&mut Room`. A single task can own the room and receive commands over a bounded channel. Keep socket writes outside the state mutation path.

A client-managed state design would shift validation and concurrent updates to the peers. A server-authoritative room makes permissions and ordering explicit and allows a common black-box suite. An in-memory state and replay window keep the pilot independent of persistence or distributed coordination. Room state lasts for one process lifetime.

## What the transport provides

The HTTP/1.1 upgrade starts a persistent, bidirectional connection. Each side can send frames independently after the handshake. TCP preserves the byte order of a particular connection. A room sequence gives the application a stable checkpoint across separate connections. A new WebSocket has no built-in access to messages from the old connection. For the handshake, control frames, and closing rules, see [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455).

## Wire protocol

Use version 1 JSON messages over one encrypted WebSocket per client. Connect to `wss://127.0.0.1:<port>/room`. Frames include `v: 1` and a `type`. A `join` frame without `after` requests a snapshot. A `move` frame carries a positive `commandId`, the last authoritative `expectedSeq`, and a `position` with integer coordinates from 0 to 7. A successful move increments the room sequence once and delivers the committed event to authorized subscribers. The reply acknowledges the committed sequence. The sender can discard an already-applied event by sequence.

A replay request carries the last event applied by the client. If the checkpoint is within the last 32 events, return exactly the subsequent events in order. If the checkpoint is older, send a snapshot with the current sequence. Reject checkpoints ahead of the current sequence. Serialize the replay or snapshot and the transition to live delivery so each subsequent update is represented exactly once in the ordered stream.

The server remembers recent command IDs in the same bounded window. A retry of the same command returns the prior acknowledgement without another broadcast. Reusing an ID with different contents inside that window produces a conflict. After eviction, retrying the original command fails the expected-sequence check. Subscribers should ignore already-applied sequence numbers and request recovery when they detect a gap.

For example, a disconnected Bob has applied sequence 40. Alice successfully moves the piece twice, committing 41 and 42. Bob asks to resume from 40, applies events 41 and 42, then accepts live events beginning at 43. If 41 has already expired, Bob installs a snapshot and resumes at its sequence plus one.

## Security and resource limits

Both backends require TLS 1.3 and negotiate `TLS_AES_256_GCM_SHA384` with the same short-lived ECDSA P-256 server certificate. The client explicitly trusts the temporary CA and verifies the loopback IP in the certificate. No plaintext listener is provided. Use a single synthetic bearer credential per CLI session. An optional `Origin` must match `https://forgebench.test`. Reject repeated origin or authorization headers.

Each move, subscription, and recovery checks room permissions. Limit incoming client messages to 1 KiB, active sockets to 32, application messages per connection to 512 per second, and pending outbound frames per socket to 64. The inbound byte limit does not apply to server replies. Clients must accept a single replay containing up to 32 events, which may exceed 1 KiB. Disconnect only the affected consumer when another frame would exceed its queue limit so it can recover on a new connection. The harness stores no credentials or private keys in the repository. See [ADR 0004](../../docs/decisions/0004-exp-003-encrypted-websockets.md).

Queue tests hold back write completions in TypeScript and leave a Tokio channel unread in Rust. Both accept 64 pending frames and evict the slow subscriber on the next enqueue without blocking other clients. Rust discards the queued backlog after eviction; an already started socket write may finish. These deterministic checks exercise application queues, not OS socket buffer capacity or network throughput.

## Verification and measurement

The state-machine tests cover idempotent retries, conflicting and stale commands, unauthorized reads and writes, invalid positions, ordered replay, and fallback to a snapshot after the retention window. Install Node from [.node-version](../../.node-version), the [pinned Rust toolchain](../../backends/rust/rust-toolchain.toml), Bash and OpenSSL. Run from the repository root:

```sh
npm --prefix backends/typescript/exp-003 ci
npm --prefix backends/typescript/exp-003 run check
npm --prefix backends/typescript/exp-003 test
(cd backends/rust/exp-003 && cargo test --locked && cargo build --locked --release)
bash experiments/exp-003/local.sh
bash experiments/exp-003/local.sh ./exp003-tls-pilot
```

Set `EXP003_RUST_BIN` if Cargo uses a custom target directory. The script generates a temporary CA and leaf certificate, starts each implementation on loopback with synthetic session tokens, and verifies TLS and the negotiated cipher. The suite rejects plaintext, TLS 1.2, an untrusted CA, a wrong certificate identity, invalid credentials, disallowed origins, and oversized messages. It checks the inclusive 1 KiB boundary and recovery gaps of 0, 1, 31, 32 and 33 events. Two writers racing on the same checkpoint must produce one commit and one stale rejection. The 33rd simultaneous connection must be refused. It also checks denied writes and subscriptions, a lost connection between events, command retries, snapshot fallback, and the transition from recovery to live delivery. The optional argument names a new directory for the pilot results.

Use a producer and observer driven by one harness clock. Alternate backend order across three repetitions. Each trial discards 30 live warmups and measures 150 live commands, 30 reconnects missing two events, and five reconnects missing 33 events. The reconnect samples include TLS connection establishment, authentication, and state recovery. The [pilot report](../../benchmarks/reports/exp-003/local-tls13/README.md) contains the observations and per-trial data. See the [benchmark methodology](../../docs/methodology.md).
