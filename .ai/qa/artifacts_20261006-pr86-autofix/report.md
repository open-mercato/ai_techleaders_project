🤖 `om-auto-qa-pr` — 📸 UI evidence (evidence-only)

**Verdict: PASS for what was exercised. Partial coverage.** The repo's generated launcher (`.ai/scripts/test-env-up.sh`) could not start the app in this environment: launchd reported no application pid. Under the skill's never-boot-by-hand rule, there was no interactive session. The evidence below comes from `tests/integration/home.integration.test.ts`, run locally at `d375ebf` against Testcontainers PostgreSQL with a real agent-browser Chrome. It passed 2/2.

| # | Route / setup | Action | Expected | Result |
|---|---|---|---|---|
| 1 | `/`, signed out, no published mentor | open at 1280px | hero, walkthrough, how it works, closing CTA. No mentor band and **no "Meet a mentor" link**. "Sign in" shown. Placeholder links gone | ✅ |
| 2 | `/` at 380px | resize | chips wrap, rows go single-column, no horizontal overflow (asserted) | ✅ |
| 3 | `/` with one published mentor | open, then click "Meet Mock Mentor" | band with real name, bio and stacks, no rating. Header shows "Meet a mentor". Arrives at `/m/<slug>` | ✅ |
| 4 | dark theme | n/a | n/a | ⚠️ not exercised |
| 5 | `/` signed in ("My workspace" → role home) | n/a | n/a | ⚠️ not exercised (unit-tested only) |

Rows 4 and 5 are still open. They are what the `needs-qa` manual pass is for. No labels were changed.
