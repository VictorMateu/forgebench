---
name: security-review
description: Review application security, authentication, authorization, input validation, WebSocket security, and multiplayer game-state integrity. Use for security-sensitive changes and threat modeling.
---

# Security Review

## Procedure

1. Identify assets and trust boundaries.
2. Identify actors and attacker capabilities.
3. Review authentication and authorization.
4. Review input validation and data exposure.
5. Review persistence and secret handling.
6. Review WebSocket event authorization.
7. Review game-state manipulation risks.
8. Identify vulnerabilities and mitigations.
9. Add negative tests for relevant threats.
10. Document residual risks.

## VTT-Specific Threats

- Unauthorized access to DM-only information
- Cross-campaign data access
- Token movement manipulation
- Client-controlled dice outcomes
- Event replay and duplicate actions
- Unauthorized room subscriptions
- Information leaks during reconnection
- Resource exhaustion from oversized messages
- Unsafe file uploads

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
