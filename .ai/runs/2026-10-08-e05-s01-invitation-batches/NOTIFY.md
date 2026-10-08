# Notify — 2026-10-08-e05-s01-invitation-batches

> Append-only log. Every entry is UTC-timestamped. Never rewrite prior entries.

## 2026-10-08T12:15:00Z — run started
- Brief: implement `.ai/specs/2026-10-06-operator.md`. The spec ships three PRs; this run is story S01 (#30). S02 (#31) and S03 (#32) follow as separate runs/PRs.
- External skill URLs: none
- Decision: child-task dispatch for S02/S03 was refused by the cockpit ("unknown project"), so the stories run sequentially in this session.
- Decision: every Step is `inline` — the steps share one service and its context; executor briefing would cost more than it saves.

## 2026-10-08T12:26:36Z — checkpoint 1 (Steps 1.1–1.3)
- typecheck, lint, full unit coverage gate green (2682 tests). DB migration + concurrency proven only by CI (no Docker here).
- Decision: script `create` retirement moved into 1.1 and `invitationsStopped` into 1.2 — each needed by the commit that made the old path stop compiling. Tasks titles unchanged.
- Decision: a published-in-time row counts as decided for D18 (it can no longer change the count) — consistent with the spec's "no row can still change the outcome".

## 2026-10-08T12:43:31Z — final gate
- Full gate green after `3.1-review-fix`. Real PostgreSQL 17 via embedded-postgres replaced the missing Docker for migrations, drift check and the concurrency tests; an API smoke run found the `openBatch` empty-where defect (`1.2-review-fix`).
- Browser integration suite deferred to CI (no Chrome).
