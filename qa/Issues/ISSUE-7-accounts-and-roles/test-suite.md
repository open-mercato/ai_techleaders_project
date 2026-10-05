# Test Plan — Issue #7 (E01 — Accounts and roles)

**Target:** https://github.com/open-mercato/ai_techleaders_project/issues/7
**Branch:** `master`
**Build:** `72eb1cb`
**Date:** 2026-09-24

## Scope

In scope:
- GitHub sign-in for mentee, mentor, and mentor+operator identities, landing on the correct home (#12)
- Cancelled GitHub authorization leaves no account (#12)
- Session expiry forcing re-authentication before any private content renders (#12)
- Sign-in screen ordering: GitHub first, email second (#12)
- Email/password registration, email verification, and sign-in as the GitHub fallback (#13)
- Generic failure message on wrong password, no session started (#13)
- Email already tied to a GitHub account refused with a pointer to GitHub sign-in (#13)
- Role guards: mentee blocked from mentor/operator surfaces, mentor blocked from operator surfaces (#14)
- Operator access driven by a live allowlist (revocation takes effect on the very next request) (#14)
- No self-service path to becoming a mentor (#14)
- Sign-out ends the session

Out of scope:
- Password reset — not built in this epic (PR #47 "Not in this PR")
- Invitation acceptance flow (#15, E02) — separate epic
- Full configurable RBAC beyond the fixed mentee/mentor/operator set
- Mentor-profile completeness UX (E02) — a related observation surfaced during TC-AUTH-003 is filed separately, see Bugs

## Risk areas

| Hotspot (from knowledge base, if any) | Concrete risk | How it's probed |
|---|---|---|
| None on file — first QA session for the auth module | Session/role logic is the highest blast-radius area in the app (risk-high label) | TC-AUTH-005, 006, 009, 010, 011 below |
| N/A | CSRF bypass on state-changing auth routes (register/login use JSON, not native forms) | TC-AUTH-016, verified by reading route wiring |
| N/A | Operator allowlist reconciliation timing (spec: checked live in both directions, no session bump) | TC-AUTH-012 |

## Exit criteria

All Critical/High cases pass. No open Critical/High defects.

## Environment

- URL: `http://127.0.0.1:36325` (ephemeral native PostgreSQL + Next.js dev server, mock GitHub identity adapter, log mailer)
- Role/login: mentee (`mock-mentee`, plus a fresh `qa-new-mentee-01`/`qa-mentee-run7` account), mentor (`mock-mentor`), mentor+operator (`mock-operator`) via the mock GitHub `login` hint
- Browser: agent-browser (headless Chrome for Testing 154.0.8037.57)

## Case inventory

| ID | Title | Type | Priority | Status |
|---|---|---|---|---|
| TC-AUTH-001 | GitHub sign-in creates a mentee account and lands on the mentee home | Smoke | Critical | ✅ Pass |
| TC-AUTH-002 | GitHub sign-in as a mentor lands on the mentor home | Functional | High | ✅ Pass |
| TC-AUTH-003 | GitHub sign-in as mentor+operator lands on /admin and can reach both surfaces | Functional | High | ✅ Pass |
| TC-AUTH-004 | Cancelling GitHub authorization creates no account | Negative | High | ✅ Pass |
| TC-AUTH-005 | Expired session redirects to sign-in with no private content shown first | Security | Critical | ✅ Pass |
| TC-AUTH-006 | Sign-in screen offers GitHub before email | Functional | Medium | ✅ Pass |
| TC-AUTH-007 | Register with email/password, verify email, land on mentee home | Smoke | Critical | ✅ Pass |
| TC-AUTH-008 | Wrong password gives a generic failure and starts no session | Negative | Critical | ✅ Pass |
| TC-AUTH-009 | Email already tied to a GitHub account is refused with a pointer to GitHub sign-in | Negative | High | ✅ Pass |
| TC-AUTH-010 | Mentee opening a mentor-only screen is refused and redirected home | Security | Critical | ✅ Pass |
| TC-AUTH-011 | Mentor-only user opening an operator screen is refused; mentor/operator is admitted | Security | Critical | ✅ Pass |
| TC-AUTH-012 | Revoked operator is refused on the next request, including client-side nav within /admin | Security | Critical | ✅ Pass |
| TC-AUTH-013 | Mentee listing users via the API is refused; only the operator may | Security | High | ✅ Pass |
| TC-AUTH-014 | Signed-in user finds no path to self-grant the mentor role | Negative | Medium | ✅ Pass |
| TC-AUTH-015 | Sign-out ends the session immediately | Functional | High | ✅ Pass |
| TC-AUTH-016 | State-changing auth route rejects a request missing the CSRF header | Security | High | ✅ Pass (code inspection) |

---

## Cases

### TC-AUTH-001 — GitHub sign-in creates a mentee account and lands on the mentee home
**Type:** Smoke
**Priority:** Critical
**Preconditions:** No existing account for the mock identity used
**Test data:** Mock GitHub login hint `qa-new-mentee-01`

**Steps:**
1. Open the sign-in page.
2. Navigate to `/api/auth/github?login=qa-new-mentee-01` (the "Continue with GitHub" link's destination).

**Expected:** Redirected to the mentee home; a new account exists tied to that GitHub identity.
**Actual:** Redirected to `/home`. Nav shows only "My sessions". Database row confirmed: `roles={mentee}`, `github_id=mock-qa-new-mentee-01`, `email_verified_at` set.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-1.png`

### TC-AUTH-002 — GitHub sign-in as a mentor lands on the mentor home
**Type:** Functional
**Priority:** High
**Preconditions:** A seeded/mock identity with the `mentor` role only
**Test data:** Mock GitHub login hint `mock-mentor`

**Steps:**
1. Navigate to `/api/auth/github?login=mock-mentor`.

**Expected:** Redirected to the mentor home, not `/admin` or the mentee home.
**Actual:** Redirected to `/mentor`. Nav shows "Mentor workspace", "Mentor profile", "Session prices", "Available times" — no admin links.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-2.png`

### TC-AUTH-003 — GitHub sign-in as mentor+operator lands on /admin and can reach both surfaces
**Type:** Functional
**Priority:** High
**Preconditions:** A seeded identity holding both `mentor` and `operator` roles
**Test data:** Mock GitHub login hint `mock-operator`

**Steps:**
1. Navigate to `/api/auth/github?login=mock-operator`.
2. Observe the landing screen.
3. Click "Mentor workspace" in the nav, then navigate back to `/admin`.

**Expected:** Lands on `/admin`; navigation reaches both the mentor and operator surfaces without a re-authorization.
**Actual:** Landed on `/admin` with "Dashboard" and "Users" (operator) plus "Mentor workspace"/"Mentor profile"/"Session prices"/"Available times" (mentor) all in the same nav. Clicking "Mentor workspace" reached `/mentor` (heading "Mentor workspace") without any re-authorization; navigating back to `/admin` succeeded. The `/mentor` page for this persona shows "Your mentor profile does not exist" with a "Try again" button rather than the "Complete your bookable offer" onboarding checklist `mock-mentor` sees — this is a legitimate, seeder-documented state (an operator can hold `mentor` with no profile) but the error-styled component reads like a transient failure rather than "set up your profile yet". Filed separately as a non-blocking, out-of-scope finding (see Bugs) since it is E02 (mentor-profile) UI, not an E01 auth/role defect — the role-guard and navigation behavior under test here is correct.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-3.png`, `screens/screen-4.png`

### TC-AUTH-004 — Cancelling GitHub authorization creates no account
**Type:** Negative
**Priority:** High
**Preconditions:** No existing account for the identity used; browser has no active session
**Test data:** `/api/auth/github/callback?error=access_denied`, the exact query GitHub sends on Cancel

**Steps:**
1. From a signed-out browser, navigate directly to the callback with `?error=access_denied`.

**Expected:** Returned to the sign-in screen with a message explaining nothing happened; no account row created.
**Actual:** Redirected to `/sign-in?cancelled=1` showing "Sign-in was cancelled and no account was created. Choose Continue with GitHub to try again." User count in the database unchanged (5 before and after). Note: repeating this from a browser that already holds a session bounces through `/sign-in` straight to that session's home instead of showing the message — expected behavior for an already-signed-in visitor, not a defect, but worth remembering when reproducing this case: use a signed-out browser.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-5.png`

### TC-AUTH-005 — Expired session redirects to sign-in with no private content shown first
**Type:** Security
**Priority:** Critical
**Preconditions:** A signed-in session whose token/cookie is expired or invalidated
**Test data:** Signed-in `mock-mentee` session, `session_version` bumped directly in the database (equivalent to a revoke)

**Steps:**
1. Sign in as `mock-mentee`.
2. Bump `session_version` for that user by 1 (server-side invalidation, cookie left untouched).
3. Navigate to `/home`.

**Expected:** Redirected to sign-in before any private content renders; no flash of protected data.
**Actual:** Redirected to `/sign-in?returnTo=%2Fhome`; the mentee's "My sessions" content was not rendered.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-6.png`

### TC-AUTH-006 — Sign-in screen offers GitHub before email
**Type:** Functional
**Priority:** Medium
**Preconditions:** None
**Test data:** N/A

**Steps:**
1. Open the sign-in page.
2. Observe the order of sign-in options top to bottom.

**Expected:** "Sign in with GitHub" appears above the email/password form.
**Actual:** Accessibility-tree order confirmed: heading, "Continue with GitHub" link, then the email/password form.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-7.png`

### TC-AUTH-007 — Register with email/password, verify email, land on mentee home
**Type:** Smoke
**Priority:** Critical
**Preconditions:** Email address not already registered
**Test data:** `qa-mentee-run7@devmentor.test` / `Correct-Horse-Battery-42!`

**Steps:**
1. Open the registration page.
2. Submit display name, email, and password.
3. Retrieve the verification link from the log mailer adapter's output and open it.

**Expected:** Account created unverified, verification link activates it, sign-in lands on the mentee home.
**Actual:** Registration showed "Check qa-mentee-run7@devmentor.test for a message... The link works for 24 hours and signs you in." Opening the logged verification link landed directly on `/home`. Database confirmed `roles={mentee}`, `email_verified_at` set, `password_hash` set.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-8.png`

### TC-AUTH-008 — Wrong password gives a generic failure and starts no session
**Type:** Negative
**Priority:** Critical
**Preconditions:** An existing verified email/password account
**Test data:** The account from TC-AUTH-007, password `Wrong-Password-1!`

**Steps:**
1. Sign out, open the sign-in page.
2. Enter the correct email and an incorrect password.
3. Submit.

**Expected:** A generic error message (does not say whether the email or the password was wrong); no session cookie set; not redirected past sign-in.
**Actual:** Message shown: "That email address and password do not match an account. Check both and try again." Stayed on `/sign-in`. A follow-up navigation to `/home` redirected to `/sign-in?returnTo=%2Fhome`, confirming no session was started.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-9.png`

### TC-AUTH-009 — Email already tied to a GitHub account is refused with a pointer to GitHub sign-in
**Type:** Negative
**Priority:** High
**Preconditions:** An account created via GitHub sign-in using a known email
**Test data:** `qa-new-mentee-01@devmentor.test` (from TC-AUTH-001)

**Steps:**
1. Open the registration page.
2. Attempt to register with the email already tied to the GitHub account.

**Expected:** Registration refused with a message pointing to GitHub sign-in instead.
**Actual:** Message shown: "This email address is already registered through GitHub. Use \"Sign in with GitHub\" instead of a password."
**Status:** ✅ Pass
**Screenshot:** `screens/screen-10.png`

### TC-AUTH-010 — Mentee opening a mentor-only screen is refused and redirected home
**Type:** Security
**Priority:** Critical
**Preconditions:** Signed in as `mock-mentee`
**Test data:** Direct navigation to `/mentor`

**Steps:**
1. Sign in as `mock-mentee`.
2. Navigate directly to `/mentor`.

**Expected:** Refused and redirected to the mentee home; no mentor-only content rendered.
**Actual:** Redirected to `/home`; also confirmed `/admin` and `/admin/users` both redirect to `/home` for this account.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-11.png`

### TC-AUTH-011 — Mentor-only user opening an operator screen is refused; mentor/operator is admitted
**Type:** Security
**Priority:** Critical
**Preconditions:** One mentor-only session, one mentor+operator session
**Test data:** `mock-mentor` (mentor only) and `mock-operator` (mentor+operator)

**Steps:**
1. Sign in as `mock-mentor` and navigate directly to `/admin`.
2. Sign in as `mock-operator` and navigate to `/admin`.

**Expected:** Mentor-only is refused and redirected away from `/admin`; mentor+operator is admitted.
**Actual:** `mock-mentor` redirected `/admin` → `/mentor`. `mock-operator` reached `/admin` and rendered the dashboard (see TC-AUTH-003).
**Status:** ✅ Pass
**Screenshot:** `screens/screen-12.png`

### TC-AUTH-012 — Revoked operator is refused on the next request, including client-side nav within /admin
**Type:** Security
**Priority:** Critical
**Preconditions:** A signed-in operator session; ability to edit `OPERATOR_EMAILS`
**Test data:** `mock-operator`'s address removed from `OPERATOR_EMAILS`

**Steps:**
1. Sign in as `mock-operator` and open `/admin` (Dashboard + Users visible).
2. Remove `mock-operator@devmentor.test` from `OPERATOR_EMAILS` and restart the app process (the allowlist is a deploy-time config value per the spec, not a live DB toggle — this stands in for a founder editing it by hand), without touching the browser's session cookie.
3. In the still-open browser tab: the dev server's own reload already re-rendered the page, dropping straight from `/admin` to `/mentor` with the Dashboard/Users links gone. Confirmed independently with explicit navigations to `/admin` and `/admin/users`.
**Expected:** The next request (including the client-side navigation) is refused; the operator surface is no longer reachable without a fresh sign-in.
**Actual:** Both explicit navigations to `/admin` and `/admin/users` redirected to `/mentor` (the account's remaining role's home) with no operator content rendered — no sign-out or fresh sign-in occurred, and `session_version` was not bumped, exactly as the spec's "checked live in both directions, no session bump" design states. Restored `OPERATOR_EMAILS` and confirmed `mock-operator` regained `/admin` access afterward.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-13.png`

### TC-AUTH-013 — Mentee listing users via the API is refused; only the operator may
**Type:** Security
**Priority:** High
**Preconditions:** A signed-in mentee session and a signed-in operator session
**Test data:** N/A

**Steps:**
1. As the mentee, attempt `/admin/users` directly (no link is shown in the mentee's own nav).
2. As the operator, click "Users" in the nav.

**Expected:** Mentee is refused (no link/button visible and the surface itself denies); operator sees the list.
**Actual:** Mentee's nav shows no "Users" link at all, and a direct `/admin/users` request redirects to `/home`. Operator's nav shows "Users" and clicking it reaches `/admin/users`.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-14.png`

### TC-AUTH-014 — Signed-in user finds no path to self-grant the mentor role
**Type:** Negative
**Priority:** Medium
**Preconditions:** Signed in as `mock-mentee`
**Test data:** N/A

**Steps:**
1. Sign in as `mock-mentee`.
2. Inspect the full rendered UI (nav + page body) for any "become a mentor" action.
3. Probe a few plausible URLs (`/become-mentor`, `/mentor/apply`, `/apply-mentor`, `/mentors/apply`).

**Expected:** No such action exists anywhere in the mentee's reachable UI.
**Actual:** The mentee's entire UI is "My sessions" + "Sign out"; no become-a-mentor affordance. All four guessed URLs render the app's generic 404 page.
**Status:** ✅ Pass
**Screenshot:** N/A (negative/absence check; see screens/screen-1.png and screens/screen-11.png for the mentee UI)

### TC-AUTH-015 — Sign-out ends the session immediately
**Type:** Functional
**Priority:** High
**Preconditions:** Signed in (used the verified TC-AUTH-007 mentee account)
**Test data:** N/A

**Steps:**
1. Sign in.
2. Click "Sign out".
3. Navigate back (browser back button) to the page that was private a moment ago.

**Expected:** Signed out immediately; the back-navigated page redirects to sign-in rather than showing cached private content.
**Actual:** Sign-out landed on `/` (hard navigation). Browser back button briefly showed `/home` in the address bar but the server redirected to `/sign-in?returnTo=%2Fhome`; no private content rendered.
**Status:** ✅ Pass
**Screenshot:** `screens/screen-15.png`

### TC-AUTH-016 — State-changing auth route rejects a request missing the CSRF header
**Type:** Security
**Priority:** High
**Preconditions:** None
**Test data:** N/A

**Steps:**
1. Confirm the app's own login/register/logout forms always submit through code paths that attach `x-devmentor-request` (there is no UI path that omits it — all three succeeded normally in TC-AUTH-007/008/015).
2. Read the route wiring: `apiHandler`'s `csrf` option defaults to `true` (`packages/core/src/http/apiHandler.ts`), and the login/register/logout routes (`packages/app/src/app/api/auth/{login,register,logout}/route.ts`) all call `apiHandler(...)` with no `{ csrf: false }` override.

**Expected:** No UI-reachable way to submit login/register/logout without the header; a request missing it is refused with 403.
**Actual:** Confirmed by code inspection per this skill's UI-only rule (no raw request was crafted to substitute for the browser test). `csrf` defaults to `true` and none of the three routes opt out.
**Status:** ✅ Pass (verified by code inspection, not browser-run — flagged per the plan's note, not claimed as a browser-verified pass)
**Screenshot:** None
