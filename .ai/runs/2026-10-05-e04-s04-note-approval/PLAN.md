# Plan — E04-S04 Phase 3: approve, decline, redraft, and the decline count (#29)

**Source doc:** `.ai/specs/2026-10-01-sessions-notes.md` (Phase 3 only)
**Branch:** `feat/e04-s04-note-approval` → stacked PR with base `feat/e04-s03-session-note` (PR #81)
**Depends on:** #81 (itself on #79) · **Closes:** #29

## Tasks

| Phase | Step | Title | Exec | Status | Commit |
| --- | --- | --- | --- | --- | --- |
| 3 | 3.1 | `note-decline.schema.ts` (+ import-free `DECLINE_COMMENT_MAX` subpath) | inline | done | |
| 3 | 3.2 | `SessionNoteService` approve / decline / redraft / answer-freeze guard | inline | done | |
| 3 | 3.3 | `POST /api/notes/[bookingId]/approve` and `/decline` | inline | done | |
| 3 | 3.4 | `notes.note.approved` / `notes.note.declined`, two notification kinds (+ enum CHECK migration), subscribers | inline | done | |
| 3 | 3.5 | `note-panel.tsx`: Approve, Decline, quoted comment, Redraft, approved-private | inline | done | |
| 3 | 3.6 | `app/admin/session-notes.tsx` + nav entry (counts only) + QA seeder states | inline | todo | |
| 3 | 3.7 | Integration scenario (agent-browser + Testcontainers) | inline | todo | |

## Goal
Spec Steps 3.1–3.7; acceptance criteria 9–14. Every new/changed production file in `coverage.include` at 100% per file.

## Non-goals
Phases 1–2 (PRs #79, #81). No un-approve, no export, no note list route.

## Risks
- Another enum-CHECK migration on `notifications` (additive). `risk-medium`.
- Spec stays in `.ai/specs/` — it moves to `implemented/` only after #79 and #81 merge.
