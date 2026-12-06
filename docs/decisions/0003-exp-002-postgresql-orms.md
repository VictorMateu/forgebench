# ADR 0003 — Typed ORM clients for PostgreSQL reads

## Status

Accepted for EXP-002.

## Context

EXP-002 compares equivalent TypeScript and Rust read clients against a shared PostgreSQL fixture. The developer approved using ORM APIs for normal query construction. The experiment needs reproducible results, explicit query semantics, and a read-only role.

## Decision

Use Drizzle with node-postgres and SeaORM with its PostgreSQL backend and Tokio. Keep ORM entities and query construction in each client's persistence module. Define lookup and keyset pagination with matching columns, filters, ordering, and limits. Bind external values through the ORM. Store shared database migrations, fixtures, and reference checks in SQL files. Use the same read-only role and cap both connection pools at the worker count.

## Alternatives and trade-offs

Direct drivers with shared SQL would hold the query text fixed and make it easier to isolate driver and decoding differences. The ORM comparison instead includes query construction and mapping behavior typical of the selected application stacks. A shared black-box check establishes matching values and ordering. The ORMs may generate SQL with different aliases, parameter order, or plan-cache behavior, so the pilot measures complete client stacks. Use database instrumentation before attributing differences to client code or PostgreSQL execution.

Use a separate experiment for writes, transactions, or other ORM choices that would require different workloads or privileges.
