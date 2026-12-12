# ADR 0004 — Encrypted WebSocket recovery

## Status

Accepted for EXP-003.

## Context

The experiment compares delivery and state recovery across TypeScript and Rust using the same two-client scenario. The developer approved WebSocket support and requires encryption, including for loopback measurements.

## Decision

Use `ws` over Node HTTPS and Axum over Tokio-rustls. Both servers listen on loopback and require TLS 1.3 with the same AES-256-GCM cipher suite and ECDSA P-256 certificate. The CLI trusts a temporary experiment CA and verifies the IP subject alternative name. Generate credentials and keys at run time.

Use a server-authoritative room with a bounded 32-event history. Authenticate the connection with synthetic bearer credentials. Check room privileges for join, replay, and moves. Serialize admission and event enqueueing with room state. In TypeScript a synchronous callback owns that transition. In Rust a short mutex guard gives the handler exclusive access and enqueues frames without awaiting socket I/O. Certificate verification protects transport identity. Application credentials and the room role control what a connection can do.

## Alternatives and trade-offs

A common TLS proxy would simplify certificate handling and could reduce differences in TLS stacks. Direct TLS exercises each selected server stack through a real encrypted connection. Socket.IO provides built-in reconnection and higher-level semantics. A shared WebSocket client keeps replay and snapshots observable in the application protocol. The pilot measures the full stacks, including OpenSSL or rustls and the loopback transport.

The runner exercises synthetic CLI sessions. A browser deployment needs a browser-compatible session mechanism and a deployment-specific origin allowlist, along with a separate security review.
