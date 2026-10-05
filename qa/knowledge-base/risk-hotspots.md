# QA risk hotspots

## Auth / roles / sessions

- **Operator authority is a deploy-time allowlist, not a live DB toggle.** `OPERATOR_EMAILS`
  is read once per process and cached (`getEnv()`/container on `globalThis`), so "revoking"
  an operator in a QA environment means editing the env value and restarting the app
  process, not just updating a database row — a live per-request re-check happens against
  that cached config, not against anything mutable at runtime. No session cookie needs to
  change and `session_version` is not bumped by design. *Seen while testing
  [Issue #7](https://github.com/open-mercato/ai_techleaders_project/issues/7) — confirming
  the "revoked operator refused on next request" acceptance criterion.*
- **A `mentor`-role account with no mentor-profile row is a legitimate, seeder-documented
  state** (`packages/db/src/seeders/database.seeder.ts`, `mock-operator`), but the Mentor
  workspace page renders it through the error/retry feedback component ("Your mentor
  profile does not exist" + "Try again") rather than an onboarding empty state — worth
  checking again once E02's mentor-profile UI is touched. *Seen while testing
  [Issue #7](https://github.com/open-mercato/ai_techleaders_project/issues/7); filed as
  FR-001, non-blocking.*
