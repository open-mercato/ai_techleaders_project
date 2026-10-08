# Checkpoint 1 — Steps 1.1–2.3

**When:** 2026-10-08T13:34:15Z
**Steps:** 1.1–2.3 (`67eec6b`..`615095e`)
**Touched areas:** `db` (Dispute entity, migration, notification kind), `core` (DisputeService, validators, operator transcript read, event, notification), `app` (five routes, session-page panel, `/admin/disputes` + detail, nav), `ui` (`CrudForm.fixedValues`), integration fixtures + `QaSessionSeeder` (delete disputes before bookings).

| Check | Result | Notes |
|---|---|---|
| `npm run typecheck` | ✅ pass | |
| `npm run lint` | ✅ pass | 0 errors; 1 pre-existing warning (prototype) |
| `npm run test:unit:coverage` | ✅ pass | 2730 tests, per-file 100% |
| `npm run build` | ✅ pass | `/admin/disputes`, `/admin/disputes/[id]` dynamic |
| Migration on PostgreSQL 17 (embedded) | ✅ | up/down; second open dispute refused by the partial index; incomplete resolution refused by the CHECK; a resolved one allows a new open one; booking delete restricted |
| Drift check | ✅ | "No changes required" from snapshot and introspection |
| API smoke (built app, seeded QA sessions) | ✅ 26/26 | `checkpoint-1-artifacts/api-smoke-output.txt`: 400/403/409 matrix, raise, list, detail with transcript, 404, mentor refused to resolve, resolve, 409 re-resolve, outcome visible, both parties notified, `refund_status` unchanged (no money moved), new dispute after resolution, pages render, CSRF |
| UI verification (browser) | ⏭️ skipped locally | no Chrome; `TC-DISPUTE-001` (Step 2.4) runs in CI |

Decision: the `dispute_resolved` notification copy landed in 1.1 (the typed copy table would not compile without it).
