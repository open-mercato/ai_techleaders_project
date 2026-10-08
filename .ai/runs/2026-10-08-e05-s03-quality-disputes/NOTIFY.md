# Notify — 2026-10-08-e05-s03-quality-disputes

> Append-only log. Every entry is UTC-timestamped. Never rewrite prior entries.

## 2026-10-08T13:20:28Z — run started
- Brief: implement story E05-S03 (#32) of `.ai/specs/2026-10-06-operator.md`; third of three PRs (S01 #91, S02 #93).
- External skill URLs: none
- Decision: `CrudForm` gains an additive `fixedValues` prop so the raise form can post the spec's `{ bookingId, reason }` body without a rendered booking field.
- Decision: a notification kind `dispute_resolved` (CHECK widened in the same migration) carries the "both parties are notified" criterion.
