---
name: architecture-review
description: Review software architecture, component boundaries, technology choices, coupling, scalability, and architectural trade-offs. Use when proposing or modifying significant architecture.
---

# Architecture Review

## Procedure

1. Identify the problem and requirements.
2. Read docs/architecture.md and relevant ADRs.
3. Identify affected components and boundaries.
4. Evaluate at least two viable approaches.
5. Compare complexity, correctness, security,
   performance, scalability, and maintainability.
6. Identify assumptions and risks.
7. Recommend the simplest adequate solution.
8. Propose an ADR for significant decisions.

## Required Output

- Problem statement
- Relevant constraints
- Candidate approaches
- Trade-off analysis
- Recommendation
- Risks and unresolved questions

Do not implement architectural changes without
approval when they cross an approval boundary.
