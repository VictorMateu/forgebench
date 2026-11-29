---
name: security-review
description: Review application security, authentication, authorization, input validation, WebSocket security, tenant isolation, and state integrity. Use for security-sensitive changes and threat modeling.
---

# Security Review

## Procedure

1. Identify assets and trust boundaries.
2. Identify actors and attacker capabilities.
3. Review authentication and authorization.
4. Review input validation and data exposure.
5. Review persistence and secret handling.
6. Review WebSocket event authorization.
7. Review unauthorized state changes and violations of invariants.
8. Identify vulnerabilities and mitigations.
9. Add negative tests for relevant threats.
10. Document residual risks.

## Threats to Consider

- Unauthorized access to restricted records and event payloads
- Cross-tenant data access
- Unauthorized state changes
- Predictable randomness or client-supplied outcomes for server-generated values
- Event replay and duplicate actions
- Unauthorized stream subscriptions
- Information leaks during reconnection
- Resource exhaustion from oversized messages
- Unsafe processing of untrusted files
- Secrets or private information in public artifacts

## Required Output

For each finding include:
- Severity
- Affected component
- Threat scenario
- Evidence
- Recommended mitigation
- Verification test

Do not claim a complete security audit.
Only test systems explicitly within project scope.
