# DevMentor — E05-S01: Invitation batches of 20 and the two-week publish report

Date: 2026-10-06
Status: active
Issue: [#30](https://github.com/open-mercato/ai_techleaders_project/issues/30) (epic #11)
Depends on: E01-S03 (operator role guard), E02-S01 (`Invitation` + acceptance,
`.ai/specs/2026-09-08-invitations.md`), E02-S03 (slots, `.ai/specs/2026-09-08-availability-slots.md`)
Design authority: `.ai/specs/product-brief.md` (D18/R17, D24/R16, D08/R07, D19/R18).
For the invitation lifecycle itself (token, acceptance, revoke/resend) the authority stays
`.ai/specs/2026-09-08-mentors-become-bookable.md` Slice 1 — this spec adds batches around it and
changes nothing inside it.

## 📝 TLDR

Today the operator (the two founders) creates invitations with the by-hand `npm run invite`
script and counts publishers in the shared note (R18); nothing represents a batch, nothing caps
20, and the D18 test of A03 — at least 5 of the first 20 invited seniors publishing a bookable
slot within two weeks of accepting — is unenforced. This spec proposes (future behavior) an
`InvitationBatch` entity with a hard cap of 20, an operator screen at `/admin/invitations` that
creates invitations inside a batch, shows the single-use link once, and shows the per-batch
two-week publish report, and the D18 stop rule displayed and enforced: when the first full batch
is decided with fewer than 5 publishers, further invitation creation is refused until the
decliner interviews are recorded.

## 📝 Problem Statement

- R17 fixes invitation batches at 20 and makes each invitation ask for one bookable session
  within two weeks of accepting; D18 makes "fewer than 5 of the first 20" the stop trigger and
  the whole arrangement the on-record test of assumption A03.
- The repo has the invitation lifecycle (E02-S01) and slots (E02-S03) but no batch:
  `Invitation.batch` is a nullable free string, nothing caps 20, nothing reports publishers,
  nothing stops creation.
- The operator has no screen: creation runs through `scripts/invite.ts` and the count lives in
  the shared operator note, which D19 explicitly wants to go quiet.

## 📝 Resolved assumptions (autonomous defaults)

The skeleton's Open Questions, resolved per the autonomous-defaults rules; each is reversible
and overridable before implementation.

- **Q1 — Scope: this spec covers story #30 only.** Epic #11 bundles three independently
  deployable capabilities; price bounds + fee (#31) and disputes (#32) get their own specs.
  *Rationale:* one deployable capability per spec; the request linked #30.
- **Q2 — The D18 test attaches to the earliest batch that reaches 20 invitations.** The
  backfilled "batch 0" (pre-existing by-hand rows) carries the test only if it actually holds
  20; a handful of founder-test invitations can never trip the stop rule.
  *Rationale:* D18's own words are "the first 20" — a denominator of 20 invited people. This is
  the reading that neither weakens D18 (a real first 20 is always tested) nor lets a few test
  rows stop the product. ⚠ NEEDS HUMAN CONFIRMATION — D18 is owned by both founders and this
  fixes its denominator semantics.
- **Q3 — `scripts/invite.ts` loses `create` and keeps `revoke`/`resend`.** The create path
  must go through the batch service so the 20-cap and the stop rule cannot be bypassed;
  revoke/resend threaten neither and their UI is deferred to a later story. The script's
  `create` action prints a pointer to `/admin/invitations` and exits non-zero. *Rationale:*
  smallest scope that closes the enforcement hole; full retirement stays reversible.
- **Q4 — The single-use link is shown once in the UI, and the mailer is best-effort.** After
  creation the response carries the link (exactly as the script prints it today) plus
  `emailSent`; the mailer-port send runs after commit and a rejection does not undo the
  invitation. *Rationale:* there is no real mail transport until the October batch configures
  one (E01-S02), so the link in the UI is what makes the feature usable at all; mail
  best-effort mirrors the B15 notification pattern where the durable record is the row.

Non-blocking, inherited from the issue: who lifts the D18 stop and how it is recorded. Default:
a nullable `resumedAt` on the batch, set by hand under R18 (logged in the shared note); a later
story may add the recording UI.

## 📝 Proposed Solution

A thin layer around the existing invitation lifecycle: a batch entity, three service
operations (open a batch, create inside a batch, report on a batch) plus a stop predicate, two
operator-only API routes, and one operator screen. No change to tokens, acceptance, revoke or
resend.

Alternatives considered:

- *Keep the free-string `batch` column and compute everything by `GROUP BY`.* Loses the cap (no
  row to lock and count against), the stop state (`resumedAt` has no home) and attribution
  (`openedBy`). Rejected.
- *A `closedAt` on the batch.* Fullness is derivable (count = 20) and a stored flag can drift
  from the count; the issue sketch named it but nothing reads it. Dropped.
- *Bulk entry (paste 20 emails), as Discourse/Slack invites do.* Right for scale, not for two
  founders hand-picking 50 seniors; one `CrudForm` per invitation keeps validation and the
  duplicate-email conflict per-row. Deferred — the service contract (one create per call) does
  not preclude it. What the market leaders *do* get right and this spec keeps: the invite link
  shown exactly once at creation (Discourse), a pending list with expiry and per-row state
  (GitHub org invitations), and refusing silent re-invites of existing members (both).

## 📝 Architecture

- `packages/db/src/entities/invitations/` gains `invitation-batch.entity.ts`; the existing
  `invitation.entity.ts` swaps its free-string `batch` for a required relation.
- `packages/core/src/services/invitations/invitation.service.ts` grows the batch operations
  and takes the `mailer` port (`services/notifications/mailer.port.ts`) from the cradle. The
  cap and the stop rule live here, not in routes, so no caller can bypass them.
- New routes under `packages/app/src/app/api/operator/invitations*` follow the
  `api/operator/payouts/run` pattern: `ownedAction`/`apiHandler` with `role: 'operator'`,
  `dynamic = 'force-dynamic'`.
- `packages/app/src/app/admin/invitations/page.tsx` joins the admin surface (shadcn via
  `@devmentor/ui`: `DataTable`, `CrudForm`, `feedback/`), guarded by
  `requirePageRole('operator', ...)` like its siblings; nav link added to the operator links in
  `packages/app/src/lib/nav.ts`.
- `scripts/invite.ts` keeps `revoke`/`resend`; `create` becomes a refusal with a pointer.

Consumers today: nobody reads `Invitation.batch` (the script merely passes a label through), so
the column swap breaks no reader. Dependents tomorrow: the decliner-interview recording story
(lifting the stop) will read/write `InvitationBatch.resumedAt`.

## 📝 Data Model

**New: `InvitationBatch`** (`invitation_batches`), via `defineSingletonEntity` like every other
entity:

| field       | type                                        | notes |
|-------------|---------------------------------------------|-------|
| base fields | `baseProperties`                            | `createdAt` is the batch's opening instant |
| `number`    | `p.integer().unique()`                      | human-facing; `0` reserved for the backfill |
| `openedBy`  | `manyToOne(User).nullable().deleteRule('restrict')` | null only for batch 0 (nobody opened it in-product) |
| `resumedAt` | `p.datetime().nullable()`                   | set ⇒ the D18 stop is lifted for good (recorded by hand under R18) |

**Changed: `Invitation`** — `batch: p.string().length(64).nullable()` is replaced by
`batch: () => p.manyToOne(InvitationBatch).deleteRule('restrict')` (required). The service
constant `INVITATION_BATCH_SIZE = 20` (R17) lives beside the service, not in the schema — the
cap is a counted rule, not a column.

**Migration `invitation-batches`** (single migration; the product is pre-launch and nothing
deployed reads the old column, so expand-then-contract across releases buys nothing):

1. create `invitation_batches`;
2. if any `invitations` rows exist, insert batch `0` and point every row at it (the old
   free-text labels are not carried over — nothing reads them; `down` restores the nullable
   string column empty, a recorded one-way loss);
3. add `batch_id` not-null with the FK.

Sensitive data: none new. The batch report exposes invitee emails — already operator-visible
via the script today, now behind `requireRole('operator')`. The raw token still exists only in
the creation response (and the mail body, which the Resend adapter never logs); it is never
persisted and never reappears in the report.

```mermaid
flowchart LR
    classDef newEntity fill:#2f6feb,color:#fff,stroke:#1b4fb0
    classDef existingEntity fill:#e5e7eb,color:#111,stroke:#9ca3af

    entity_1["InvitationBatch"]:::newEntity
    entity_2["Invitation (changed: batch becomes FK)"]:::newEntity
    entity_3["User"]:::existingEntity
    entity_4["MentorProfile"]:::existingEntity
    entity_5["Slot"]:::existingEntity

    entity_2 -->|"n-1 batch"| entity_1
    entity_1 -->|"n-1 openedBy (nullable)"| entity_3
    entity_2 -->|"n-1 acceptedBy (nullable)"| entity_3
    entity_4 -->|"1-1 user"| entity_3
    entity_5 -->|"n-1 mentorProfile"| entity_4
```

The takeaway: the publish check walks `Invitation.acceptedBy → User → MentorProfile → Slot` —
all existing edges; the only new edge is `Invitation → InvitationBatch`.

## 📝 Service contract (`InvitationService`)

- `openBatch()` → `{ id, number }`. Operator-only (reads the cradle session, `requireRole`).
  Number = max + 1 (starting at 1). Refused with `ConflictError` while `invitationsStopped` —
  opening a batch *is* preparing further invitations.
- `createInBatch(batchId, { email, stackTags })` → `CreatedInvitation & { emailSent: boolean }`.
  Operator-only. Inside one transaction: lock the batch row (`PESSIMISTIC_WRITE`), refuse when
  stopped, count the batch's invitations — **revoked rows included; a revoke never frees a
  seat** (R17 counts invitations sent, and a freed seat would let revoking an expired row
  shrink a failing test batch below 20 and erase its result) — and refuse the 21st with
  `ConflictError('This batch is full; open a new batch.')`, then run the existing `create`
  logic unchanged (normalized email, already-a-mentor and pending-duplicate conflicts, token
  pair, TTL snapshot). After commit, `mailer.send` a plain-text invitation carrying the link;
  a rejection is caught and reported as `emailSent: false`. The locked batch row is what makes
  two racing creates at 19/20 serialize.
- `report(batchId, now)` → per invitation: email, stackTags, state
  (`pending` / `expired` / `revoked` / `accepted`), `acceptedAt`, `publishDueAt` (the snapshot
  the mentor was shown — never recomputed from `acceptedAt`), and `published`:
  `yes` when the accepted user's `MentorProfile` has any `Slot` with
  `createdAt <= publishDueAt` (removed slots count — D18 measures the act of publishing),
  `pending` while `now < publishDueAt` and no such slot, else `no` (unaccepted rows carry
  their state instead of a publish verdict). Plus the counts the UI prints: sent (all rows,
  revoked included), accepted, published-in-time.
- `invitationsStopped(now)` → `{ stopped, batchNumber?, publishers?, required: 5 }`. The
  **test batch** is the lowest-numbered batch with ≥ 20 invitations (Q2) — a designation that
  can never be undone, because rows are never deleted and revokes don't shrink the count. It
  is **decided** when no row can still change the outcome: every invitation is revoked,
  accepted with `publishDueAt <= now`, or unaccepted and expired. Stopped iff a test batch
  exists, is decided, its published-in-time count < 5, and `resumedAt` is null. The stop
  refuses `openBatch` and `createInBatch`; it never blocks acceptance of already-sent
  invitations, revoke, or resend.

The existing `create(input)` with the free `batch?: string` input drops that field and becomes
internal to `createInBatch`'s flow; the script no longer calls it (Q3).

## 📝 API Contracts

All enveloped, operator-only (`403 forbidden` otherwise), CSRF header required on POST as
everywhere, `dynamic = 'force-dynamic'`:

- `GET /api/operator/invitation-batches` → `{ batches: [{ id, number, openedAt, openedBy,
  resumedAt, counts: { sent, accepted, published } }], stop: invitationsStopped() }` — newest
  batch first.
- `POST /api/operator/invitation-batches` (no body) → `openBatch()`. `409 conflict` when
  stopped.
- `GET /api/operator/invitations?batch=<id>` → `report(batchId)` rows. `404` for an unknown
  batch; `400` for a missing/malformed `batch` param.
- `POST /api/operator/invitations`, body validated by
  `packages/core/src/validators/invitations/invitation-create.schema.ts`
  (`{ batchId: uuid, email: email, stackTags: nonempty subset of STACK_TAGS }`, R16) →
  `createInBatch(...)`. `409` for full batch / stopped / duplicate pending / already a mentor
  (each with its own message); `422` for schema failures.

No new events: the event map keeps only `invitations.invitation.accepted`; nothing consumes a
creation event and a contract nobody reads would be surface for its own sake.

## 📝 UI/UX

**`/admin/invitations`** — operator surface, shadcn inside `AppShell`. Nav link `Invitations`
in `lib/nav.ts` (operator list, after `Users`), `h1` spelled identically per the nav-label
rule. Only what is unique:

- **Stop banner** (role `alert`), when `stop.stopped`: *"Invitations are stopped: fewer than 5
  of the first 20 published within two weeks; interview the decliners first."* The
  new-invitation form and the open-batch action are not rendered while stopped — the refusal
  is not only server-side.
- **Per batch** (newest first): heading `Batch <number>`, the count line
  *"x of 20 sent, y accepted, z published within two weeks"*, and a `DataTable` of the report
  rows (email, tags as chips, state, accepted date, publish-due date via `LocalTime`,
  published yes/no/pending). States via the `feedback/` components; an operator with no
  batches sees an `EmptyState` inviting them to open batch 1.
- **Invite form** — `CrudForm` (email, stack-tag choice from the four) targeting the newest
  batch; shown only while that batch has a free seat, otherwise replaced by the
  "Open a new batch" action (a deliberate act, R17 — opening happens only here, never
  implicitly on the 21st create).
- **The link, once** — the create response's `link` is rendered a single time with a copy
  affordance and the sentence that it will not be shown again; when `emailSent` is false the
  same panel says the email could not be sent and the link must be delivered by hand.

## 📝 Edge Cases & Failure Scenarios

- *Two creates race at 19/20:* the batch-row lock serializes them; the loser gets the
  batch-full `409` and the UI swaps the form for "Open a new batch".
- *Mailer down (`ServiceUnavailableError`):* the invitation exists, the response says
  `emailSent: false`, the operator sends the link by hand. No retry queue — resend (script)
  already rotates and re-prints a link.
- *Revoke before acceptance:* the row stays in the batch as `revoked` and **keeps its
  seat** — a typo'd email burns one of the 20, visibly in the report. The alternative (a
  freed seat) was rejected because an expired unaccepted row is still revokable, so freeing
  its seat would let a failing test batch be shrunk below 20 and its D18 result erased. A
  revoked row counts as a non-publisher in the test batch — strictly against the operator,
  never a loophole. An *accepted* invitation cannot be revoked at all (E02-S01).
- *Resend of a pending row:* rotates token and expiry (existing behavior); `publishDueAt` is
  snapshotted only at acceptance, so resending never moves a publish window.
- *Slot published then removed:* still `published: yes` — the act D18 measures happened.
- *Accepted user without a `MentorProfile` row* (defensive — acceptance creates it):
  `published: no/pending`, never a crash.
- *Batch 0 with fewer than 20 rows:* never the test batch; the first in-product batch of 20
  carries D18 (Q2 ⚠).
- *Revoke inside the full test batch:* changes nothing — the count and the designation are
  immune to revokes (pinned by a test, so weakening it is a deliberate act).
- *Stop while invitations are still pending:* they remain acceptable; D18 stops *sending*,
  not accepting.
- *Lifting the stop:* `resumedAt` set by hand (SQL under R18, logged in the shared note) —
  the open question the issue carries as non-blocking; no UI in this story.
- *Non-operator:* `403` from every route; `/admin/invitations` redirects via
  `requirePageRole` (both page branches tested, per the guarded-page testing rule).

## 📝 Non-goals

- Any change to the invitation lifecycle itself: token shape, acceptance, revoke, resend
  (E02-S01 owns them).
- A revoke/resend UI (the script keeps both, Q3) and bulk/CSV entry.
- Recording the decliner interviews and lifting the stop in-product (`resumedAt` by hand
  under R18; the issue's non-blocking open question).
- A real mail transport (E01-S02 owns the adapter; this story only calls the port).
- Price bounds + platform fee (#31) and disputes (#32) — sibling stories, own specs.

## ✅ Acceptance criteria

- Given the operator, When they create an invitation with an email and stack tags from the
  four, Then an invitation link exists, is shown exactly once with whether the email was
  sent, and the batch's count line updates. (R16, R17)
- Given a batch holding 20 invitations (revoked included), When the operator tries to add a
  21st, Then the product says the batch is full and opening a new batch is a separate,
  deliberate act. (R17)
- Given an accepted invitation, When its snapshotted publish-due date passes, Then the
  report shows whether that mentor published at least one slot in time, and the batch's
  publisher count. (D18)
- Given the first batch of 20 decided with fewer than 5 publishers, When the operator opens
  `/admin/invitations` or tries to create or open anything, Then the stop message is shown
  and creation is refused — while already-sent invitations remain acceptable. (D18)
- Given a non-operator, When they request any `/api/operator/invitation*` route or
  `/admin/invitations`, Then they are refused (403 / redirect). (negative)
- Given `npm run invite -- create`, When it runs, Then it refuses with a pointer to
  `/admin/invitations`, while `revoke` and `resend` still work. (Q3, negative)

## 📝 Risks & Impact Review

- `risk-high`: this screen creates the links that grant the `mentor` role (the only
  self-service role grant, R07) and enforces a product-stopping rule. `needs-qa`, second
  reviewer.
- Breaking (PR body per `BACKWARD_COMPATIBILITY.md` "How to make a breaking change"): §5 the
  `npm run invite` script loses `create` (affected: the two founders; migration: use
  `/admin/invitations`); §3 the `invitations.batch` column swap + new table (`up` and `down`;
  the free-text label loss is called out above). Additive, no paperwork: new routes, nav link,
  page.
- Product-direction calls (not defects): the Q2 denominator reading (⚠ above) and the
  burned-seat rule (a revoked invitation keeps its seat and counts against the test) are
  interpretations of D18/R17 for both founders to confirm; everything else is mechanics.
- **The stop ships without its in-product undo.** Lifting D18 is raw SQL on `resumedAt`
  logged in the shared note — an out-of-band recovery for an in-product enforcement. This is
  the issue's own deferral ("set by hand or by a later story", open question owned by both
  founders), accepted here because the stop firing at all means mentor-side work pauses for
  decliner interviews anyway; the recording story should land before the stop can plausibly
  fire (two weeks after the first full batch accepts).
- Rollback: `down` migration restores the previous shape; reverting the PR restores the
  script's `create`. The stop rule holds no hidden state — it is recomputed from rows, so a
  wrong stop verdict is fixed by fixing data or `resumedAt`, not by migration.

## 📝 Decisions in play

Relied on: D18/R17 (both founders), D24/R16 (founder A), D08/R07 (founder A), D19/R18 (both
founders). Superseded: none. The Q2 default fixes D18's denominator semantics and needs both
founders' nod (⚠ above).

## 📋 Phasing

- **Phase 1 — Batch model, service rules, script `create` retirement.** Entity, migration,
  service operations, stop predicate — and the script's `create` refusal, which must land
  here, not later: the required `batch` FK and the dropped `batch?: string` input break the
  script's `create` in this phase anyway, so its refusal-with-pointer ships in the same
  change. Shippable: the app builds and runs; revoke, resend and acceptance of already-sent
  invitations are untouched. **Deliberate gap:** between Phase 1 and Phase 3 there is no way
  to create a new invitation — accepted, because the operator is the two founders and the
  phases land back-to-back on one story; a throwaway batch-aware script shim is not worth
  its tests.
- **Phase 2 — Operator API.** The two routes + validator. Shippable: contract reachable and
  tested; no UI yet.
- **Phase 3 — Operator screen.** Page, nav, link-once panel, D18 banner, integration
  coverage. Shippable: the full story; the shared-note counting stops.

## 📋 Implementation Plan

**Phase 1**
1. `invitation-batch.entity.ts` (+ entity test), registered in the `db` entity index.
2. Migration `invitation-batches` (create table, conditional batch-0 backfill, `batch_id`
   not-null FK, drop `batch` string; `down` restores). Verify `db:migrate` /
   `db:migrate:down` both ways on a seeded database.
3. Service: `INVITATION_BATCH_SIZE`, `openBatch`, `createInBatch` (batch lock, cap, stop
   check, mailer best-effort), drop the `batch?: string` input from `create`. Unit tests:
   cap at 20/21, racing creates (lock observed via transactional stubs), stopped refusals,
   mailer rejection → `emailSent: false`, tags outside R16 refused.
4. `scripts/invite.ts`: `create` → refusal message pointing at `/admin/invitations`
   (+ regression test; revoke/resend tests unchanged); `README.md` script description
   updated. Lands with step 3 because the FK change breaks the old `create` regardless.
5. Service: `report` and `invitationsStopped`. Unit tests pinned to the boundaries: slot at
   exactly `publishDueAt` counts; one second later does not; batch of 19 never tests;
   undecided batch (one pending unexpired row) never stops; 5 publishers never stops;
   4 publishers + decided stops; `resumedAt` lifts; batch 0 with 20 rows is the test batch;
   revoking rows in the full test batch changes neither its designation nor the verdict
   (pinned so weakening the burned-seat rule is a deliberate act). This step is the entire
   blast radius of the Q2 ⚠ default: a founder override rewrites this predicate and these
   tests, nothing else.
6. `coverage.include` entries for every file above; `npm run test:unit:coverage` green.

**Phase 2**
7. `invitation-create.schema.ts` (+ tests).
8. `api/operator/invitation-batches/route.ts` and `api/operator/invitations/route.ts`
   (+ route tests: success, each 4xx, non-operator 403, missing-`params` guard).

**Phase 3**
9. `admin/invitations/page.tsx` + colocated client component(s): banner, batch tables, form,
   link-once panel. Unit tests for both guard branches and every UI state (jsdom pragma for
   the client parts).
10. Nav link + `nav.test.ts` expectation; `admin/layout` untouched.
11. Integration: operator signs in, opens batch 1, invites, sees the link panel and
    "1 of 20 sent"; a mentor requesting `/admin/invitations` and `POST
    /api/operator/invitations` is refused. Uses the seeded mock operator/mentor.
12. Gate: `npm run typecheck && npm run lint && npm run test:unit:coverage && npm run build`,
    integration suite, PR body breaking-changes section, labels `feature`,
    `risk-high`, `needs-qa`.
