# EXP-001 conformance results

The shared suite ran against each backend before measurement in both segments.

| Segment | Backend | Passed | Failed |
| --- | --- | ---: | ---: |
| 1 | TypeScript | 9 | 0 |
| 1 | Rust | 9 | 0 |
| 2 | TypeScript | 9 | 0 |
| 2 | Rust | 9 | 0 |

## Passed cases

- health and deterministic seed, paged in UUID order
- creates, reads, atomically updates, clears and deletes an item
- missing resources and invalid IDs give stable distinct errors
- pagination rejects unknown, duplicate, and noncanonical inputs
- rejects malformed JSON, invalid encoding, and unsupported media
- rejects bad shape, unknown fields, wrong types, enum and invariant violations
- accepts Unicode, nulls, binary64 integer forms and numeric boundaries
- enforces the inclusive byte limit for both writing endpoints
- concurrent writes preserve unique IDs and atomic state transitions
