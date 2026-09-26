**QA verdict: ✅ READY TO MERGE**

I signed in through the real sign-in and registration screens as a mentee, a mentor, and a combined mentor+operator, using GitHub sign-in and the email/password fallback, and checked every role's screens against every other role's. Everyone landed on their own home, nobody could open a screen meant for a different role, a cancelled GitHub sign-in and a wrong password both failed safely with no account or session created, and taking away an operator's access shut them out of the admin area on their very next request without needing to sign out.

## What was tested and results
| # | Scenario | Result |
|---|---|---|
| 1 | GitHub sign-in creates a mentee account, lands on the mentee home | ✅ Pass |
| 2 | GitHub sign-in as a mentor lands on the mentor home | ✅ Pass |
| 3 | GitHub sign-in as mentor+operator lands on /admin, reaches both surfaces | ✅ Pass |
| 4 | Cancelling GitHub authorization creates no account | ✅ Pass |
| 5 | An invalidated session is sent to sign-in before any private content shows | ✅ Pass |
| 6 | Sign-in screen offers GitHub before email | ✅ Pass |
| 7 | Register with email/password, verify email, land on the mentee home | ✅ Pass |
| 8 | Wrong password gives a generic failure, starts no session | ✅ Pass |
| 9 | An email already tied to GitHub is refused with a pointer to GitHub sign-in | ✅ Pass |
| 10 | A mentee opening a mentor-only screen is refused and sent home | ✅ Pass |
| 11 | A mentor is refused from /admin; mentor+operator is admitted | ✅ Pass |
| 12 | A revoked operator is refused on the next request, no sign-out needed | ✅ Pass |
| 13 | A mentee can't reach the users list; the operator can | ✅ Pass |
| 14 | No path anywhere lets a signed-in user grant themselves the mentor role | ✅ Pass |
| 15 | Signing out ends the session immediately, back button shows nothing private | ✅ Pass |
| 16 | Login/register/logout require the app's CSRF header | ⚠️ Needs human check (verified by reading the route code, not a browser request) |

## Bugs
No bugs found in E01 (accounts and roles) itself. One non-blocking, out-of-scope finding: a mentor-role account with no mentor profile yet (a legitimate state per the seeder, e.g. an operator who also holds mentor) sees an error-styled "Your mentor profile does not exist" alert instead of a first-time setup prompt — that's E02 (mentor-profile UI), not an E01 defect. Filed as `bugs/FR-001-mentor-without-profile-error-styling.md`.

## Environment
`master` @ `72eb1cb`, `http://127.0.0.1:36325` (ephemeral native PostgreSQL + Next.js dev server), roles mentee/mentor/mentor+operator via the mock GitHub identity adapter and a fresh email/password account, headless Chrome for Testing 154.0.8037.57 via agent-browser.
