# Requirements

ForgeBench compares equivalent implementations of a multiplayer VTT. The study covers static and runtime correctness, server-side security, real-time behavior, performance, maintainability, and development effort. The same React client should work against either backend in a browser and through the desktop host.

## Functional scope

| Area | Required behavior |
| --- | --- |
| Users and campaigns | Identify users and enforce campaign membership. Differentiate Dungeon Master (DM) and player capabilities within each campaign. |
| Characters and world entities | Represent player characters, NPCs, and other entities. Enforce visibility for public, private, and DM-only information. |
| Rooms and maps | Allow authorized users to join multiplayer rooms and view maps. Apply only token moves that the actor is allowed to make and that satisfy game rules. |
| Dice and combat | Generate dice results on the server and enforce the combat turn order. |
| Chat | Deliver text messages within an authorized room and apply message validation. |
| Synchronization | Deliver room changes over WebSockets in deterministic order. Recover the client's authorized state after interruption or refresh. |

Voice chat, AI, MCP, offline synchronization, and advanced RPG rules are future experiments.

## Correctness and backend parity

- A client submits intent. The server resolves the actor, checks permissions and game rules, and commits the authoritative outcome.
- Both backends use the same schema, migrations, fixture data, contracts, and functional and security cases. Framework-specific unit tests can supplement the shared cases.
- The shared suite checks successful actions, malformed input, boundaries, authorization failures, concurrent ordering, and recovery. A rejected command leaves game state unchanged.
- Parity covers response shapes, error semantics, authorized state, and externally observable event order. For a nondeterministic action such as a dice roll, use a controlled test source or compare observable invariants such as bounds and the consistency of the recorded result.

## Security requirements

- Validate every untrusted input at the transport boundary. Resolve identity from verified credentials and check campaign, room, and object permissions on the server.
- Apply visibility rules to responses, live events, and recovery data. Test isolation with users and objects in at least two campaigns and with mixed DM and player roles.
- Use parameterized SQL, scoped database credentials, and vetted cryptographic primitives. Keep credentials out of source, logs, and benchmark artifacts.
- Cover unauthorized token movement, disallowed room subscriptions, client-supplied dice outcomes, and hidden state exposure with automated negative cases. Define message size limits and duplicate command behavior before exposing WebSocket commands.

The [architecture proposal](architecture.md) lists the decisions that need to be resolved before the relevant work starts.
