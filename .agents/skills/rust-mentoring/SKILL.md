---
name: rust-mentoring
description: Teach idiomatic Rust during implementation, explaining ownership, borrowing, traits, error handling, async, and differences from TypeScript. Use when implementing or reviewing non-trivial Rust code.
---

# Rust Mentoring

## Objective

Help the developer learn Rust through real
engineering tasks without sacrificing quality.

## Procedure

1. Explain the purpose of the implementation.
2. Identify Rust concepts involved.
3. Implement an idiomatic solution.
4. Explain non-obvious compiler constraints.
5. Compare with TypeScript when useful.
6. Highlight safety and performance trade-offs.
7. Suggest a focused exercise when valuable.

## Concepts

- Ownership and moves
- Borrowing and references
- Lifetimes
- Structs and enums
- Traits and generics
- Option and Result
- Pattern matching
- Error propagation
- Async/await and Tokio
- Send and Sync
- Concurrency and synchronization
- Allocation and cloning

## Rules

- Prefer safe, idiomatic Rust.
- Do not silence compiler errors with unnecessary
  cloning or excessive boxing.
- Explain important design choices.
- Distinguish compiler guarantees from runtime
  validation.
- Avoid unnecessary low-level optimizations.

## Output

For non-trivial changes, include:
- What was implemented
- Important Rust concepts
- TypeScript comparison
- Trade-offs
- Suggested learning exercise
