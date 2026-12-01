# Threat model: DevMentor platform

**Scope:** the whole system: `@devmentor/app` with `core` and `db`, the operator CLI, the container deployment, and the Stripe, GitHub and Resend integrations
**Code reviewed:** `origin/master` at `99948ec`
**Last updated:** 2026-10-29
**Owner:** DevMentor maintainers

DevMentor is a Next.js marketplace:

- Mentees book and pay for text sessions with mentors.
- Mentors join by invitation, publish a profile, prices and availability slots, answer
  sessions, write notes for the mentee to approve, and are paid out through Stripe.
- Operators administer accounts and run payouts.

Authorization holds up well. Every booking, session, note, notification and payout query
is scoped to the parties involved; the CSRF check is central; the Stripe webhook is
signature-verified and de-duplicated; prices come from the server.

The serious risks are in two places:

- **Account lifecycle.** Re-registering an unverified address replaces its password, and
  the verification link is bound only to the user id. A verification link also stays a
  reusable sign-in for 24 hours (T-01, T-02, T-03).
- **Money state.** Repeating checkout, paying late, or paying with a delayed method can
  leave a charge captured with no confirmed booking and no automatic refund (T-16, T-17).
  Payouts that are held or failed are never retried (T-21).

## 1. What are we working on?

### System profile

| Application | Type | Stack | Deployed as | Auth | Tenancy | AI |
| --- | --- | --- | --- | --- | --- | --- |
| `@devmentor/app` (+ `core`, `db`) | Browser web app + JSON API + Stripe webhook receiver | Next.js 16, React 19, MikroORM v7, PostgreSQL 17, Stripe SDK | One Node container (`Dockerfile`, `docker-compose.deploy.yml`) behind a Dokploy reverse proxy | HS256 JWT in `devmentor_session` cookie (HttpOnly, SameSite=Lax, Secure in production, 24h); email + password (scrypt) or GitHub OAuth; `sessionVersion` revocation. The webhook authenticates by Stripe signature. | Single tenant. Isolation is per party (the mentee and mentor of a booking) and per role (mentee, mentor, operator) | None |
| Operator CLI (`scripts/invite.ts`, `scripts/payouts-run.ts`, seeders, migrations) | CLI | tsx, same `core` services | Run by an operator with database and Stripe credentials | None of its own: shell and DB access is the credential | n/a | None |

Architecture: a modular monolith. Routes stay thin (`apiHandler`, `makeCrudRoute`,
`owned-route.ts`) and call services resolved from an awilix request scope. The services
enforce role and party checks themselves.

Data stores: PostgreSQL holds:
- users (password hash, `email_verified_at`, `session_version`)
- invitations (token SHA-256)
- mentor profiles, prices and slots
- bookings (status, price, Stripe ids, refund status)
- session messages and answers, session notes
- notifications, payouts, processed webhook events
- rate-limit counters

External systems:
- **Stripe:** Checkout to collect payment, refunds, and Connect transfers for payouts.
  Connect onboarding is not built, so `stripeConnectAccountId` is set outside the app.
- **GitHub OAuth:** sign-in.
- **Resend:** plain-text email.

Multi-tenancy: none. "Another tenant" means another user. Ownership comes from the
session's `userId` inside each service query, never from a request field. Examples:
- `slot.service.ts:156`
- `booking.service.ts:468, 490, 575`
- `text-session.service.ts:191-202` (the `party()` check)
- `payment.service.ts:139`
- `payout.service.ts:189`

### Assets

- **Money:** mentee charges, refunds, mentor payouts, the platform fee.
- **User accounts and sessions**, in particular operator accounts (`OPERATOR_EMAILS`).
- **Private session content:** questions, answers and notes exchanged between two people.
- **Marketplace availability:** mentors' bookable time.
- **Personal data:** emails, display names, which addresses have accounts, booking history.
- **Secrets:** `SESSION_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `GITHUB_CLIENT_SECRET`, `MAIL_API_KEY`, `POSTGRES_PASSWORD`.
- **Mail sender reputation and mail spend.**

### Actors

| Actor | Access | Motivation |
| --- | --- | --- |
| Anonymous internet user | Public pages, `/api/auth/*`, `/api/health`, `/api/mentors*`, `/api/invitations/[token]`, `/api/payments/webhook` | Take over accounts, forge payment events, flood mail |
| Signed-in mentee | Own bookings, sessions, notes, notifications | Read other people's sessions, get sessions for free, block mentors' calendars |
| Signed-in mentor | Own profile, slots, sessions, payouts | Read other mentors' data, book themselves, raise their own payout |
| Operator | `/admin`, `/api/users`, payout run, CLI | Trusted; misconfiguration and repudiation are the risks |
| Someone holding a forwarded or leaked email link | Verification or invitation URL | Sign in as the link's owner |
| Stripe (or someone spoofing it) | Webhook endpoint | Confirm or refund bookings |
| Compromised dependency or CI | Build and runtime | Supply chain |

### Entry points

| Entry point | Auth required | Notes |
| --- | --- | --- |
| `POST /api/auth/register`, `/login`, `/logout` | No / no / session | Rate limited in `user.service.ts`: sign-in per IP and per email; registration per IP only |
| `GET /api/auth/verify-email?token=` | No: the token is the credential | Navigated route; sets a session cookie |
| `GET /api/auth/github`, `/github/callback` | No | Signed `state` bound to a cookie; no PKCE |
| `GET /api/invitations/[token]`, `POST .../accept` | Accept needs a verified session whose email matches the invitation | Lookup returns the invited email |
| `/api/mentors/me/*`, `/api/availability/slots[/id]` | Mentor | `owned-route.ts` plus a role check in the service |
| `GET /api/mentors`, `/api/mentors/[slug]`, `/m/[slug]` | No | Published and priced profiles only; at most 100 |
| `GET, POST /api/bookings`; `POST /api/bookings/[id]/cancel`, `/checkout` | Mentee (list also mentor) | Price and mentee come from the server; cancel and checkout check ownership |
| `/api/sessions/[bookingId]`, `/messages`, `/answer` | A party to a confirmed booking | Message length and count limits |
| `/api/notes/[bookingId]` (+ `/send`, `/approve`, `/decline`) | A party; mentor writes, mentee approves | State machine under row locks |
| `/api/notifications` | Session | Scoped to the recipient, at most 50 |
| `POST /api/payments/webhook` | Stripe signature (`csrf: false`) | The only CSRF opt-out |
| `GET /api/mentor/payouts`; `POST /api/operator/payouts/run` | Mentor / operator | |
| `GET, POST /api/disputes` | A party to a confirmed booking | One open dispute per booking (partial unique index); the reason comes from the party, the outcome only from the operator |
| `GET /api/operator/disputes[/id]`; `POST /api/operator/disputes/[id]/resolve` | Operator | The detail reads the session transcript; resolving records the outcome and never moves money |
| `GET, PUT /api/operator/settings` | Operator | Price bounds and platform fee; one row under a row lock, `updated_by_id` is the only record of who changed it (T-15) |
| `GET /api/users`, `/admin/*` | Operator (checked live against `OPERATOR_EMAILS`) | Checked in the route and the service |
| `GET /api/health` | No | Returns `databaseError` text |
| `npm run invite`, `payouts:run`, `db:seed` | Shell + DB credentials | |

### Data flow and trust boundaries

```mermaid
flowchart LR
  subgraph internet [Untrusted: internet]
    Visitor[Anonymous visitor]
    Member[Mentee or mentor]
    Attacker[Attacker: anonymous or own account]
  end
  subgraph edge [Semi-trusted: deployment edge]
    Proxy(Reverse proxy, Dokploy)
  end
  subgraph app [Trusted: DevMentor app container]
    API(Pages and API routes via apiHandler)
    Core(core services: auth, bookings, sessions, notes, payments, payouts)
  end
  subgraph ops [Trusted: operator shell]
    CLI(invite, payouts-run, seeders)
  end
  subgraph data [Trusted: data]
    DB[(PostgreSQL: users, bookings, messages, notes, payouts, webhook events)]
  end
  subgraph ext [Semi-trusted: providers]
    Stripe[Stripe Checkout, refunds, transfers]
    GitHub[GitHub OAuth]
    Mail[Resend mail API]
    Inbox[User mailbox]
  end
  Visitor -->|"register, sign-in (T-01, T-08, T-09, T-10)"| Proxy
  Attacker -->|"victim email, foreign booking IDs, cross-site requests (T-01, T-04, T-05, T-07)"| Proxy
  Member -->|"session cookie, bookings, messages, notes (T-06, T-19, T-20)"| Proxy
  Proxy -->|"x-forwarded-for, request (T-09, T-11, T-12)"| API
  API -->|"session, validated input (T-03, T-05, T-16)"| Core
  Core -->|"party-scoped queries (T-04)"| DB
  CLI -->|"invitations, payout runs, seeded accounts (T-13, T-15, T-21)"| DB
  Core -->|"checkout, refund, transfer (T-16, T-21)"| Stripe
  Stripe -->|"signed webhook: payment completed, refunded (T-17, T-18)"| API
  Core -->|"verification and booking emails with display names (T-08, T-22)"| Mail
  Mail -->|"reusable verification link (T-02)"| Inbox
  Inbox -->|"GET verify-email issues session (T-01, T-02)"| API
  API <-->|"OAuth code, state, verified email (T-14)"| GitHub
  classDef boundary stroke-dasharray: 5 5
  class internet,edge,app,ops,data,ext boundary
```

Boundaries:
- browser ↔ edge ↔ app
- app ↔ PostgreSQL
- app ↔ Stripe, in both directions (API calls out, signed webhooks in)
- app ↔ GitHub and Resend
- mailbox ↔ app, where an emailed link acts as a credential
- operator shell ↔ PostgreSQL and Stripe

Diagram source: `docs/security/threat-model.mmd`. Render it with
`npx @mermaid-js/mermaid-cli -i docs/security/threat-model.mmd -o docs/security/threat-model.svg`.

### AI components

None at runtime. The `.agents/` and `.claude/` skills are development tooling, not part of
the deployed product, and are out of scope. Re-run this model when an AI feature is added.

### Assumptions and open questions

- [ ] The Dokploy proxy terminates TLS and adds exactly one `x-forwarded-for` hop. That
      matches `TRUSTED_PROXY_HOPS=1` in `docker-compose.deploy.yml:50`. If the hop count
      is wrong, per-IP limits either switch off or can be spoofed (T-09).
- [ ] Whether the proxy adds security headers. The app sets none (T-11).
- [ ] `docker-compose.deploy.yml` passes no `PAYMENT_GATEWAY` or `STRIPE_*`. As configured,
      production gets the real Stripe adapter without keys, so it cannot take payments.
      Confirm how Stripe secrets reach production before launch.
- [ ] The Checkout session sets no `payment_method_types`, so the Stripe dashboard decides.
      Whether delayed methods (bank debits, transfers) are enabled decides the likelihood
      of T-17.
- [ ] Stripe Connect onboarding is not implemented
      (`.ai/specs/2026-09-08-stripe-connect-onboarding.md`). `stripeConnectAccountId` is
      written outside the app; who writes it, and how, is not recorded (T-21).
- [ ] Emails are stored as typed, without normalization (`validators/auth/fields.ts`).
      `OPERATOR_EMAILS` and invitation matching are lowercased. Not confirmed: whether the
      operator check lowercases the user's email.

## 2. What can go wrong?

L = likelihood, I = impact (H / M / L). File paths are under `packages/` unless they say
otherwise; `svc/` means `packages/core/src/services/`.

| ID | Threat | STRIDE | Where | L | I | Response | Control today | How we verify | OWASP / CWE |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-01 | Attacker re-registers a victim's unverified email with their own password. When the victim clicks any still-valid verification link, the account is verified with the attacker's password. The victim's later re-registration is refused with 409. | S, E | `svc/auth/user.service.ts:272-274, 860`; `svc/auth/email-verification.service.ts:170-175` | H | H | Mitigate: bind the verification token to a per-registration nonce stored on the row and rotated on every claim, so earlier links stop working; bump `sessionVersion` on claim | None: the token carries only `sub: user.id` | Unit test: register, re-register with a second password, then the first link is refused. Integration test of the same flow in the browser | A07:2025, API2:2023, CWE-287, CWE-640 |
| T-02 | A verification link is a reusable 24h sign-in: it issues a session on every visit, and sign-out does not cancel it. A forwarded, logged or mail-scanner-fetched link gives a session; a planted link signs a victim into the attacker's account (login CSRF). | S | `svc/auth/email-verification.service.ts:258-273`; `app/src/app/api/auth/verify-email/route.ts:50-64` | M | H | Mitigate: single-use. Issue a session only on the unverified-to-verified transition; afterwards redirect to sign-in | None | Unit test: a second `verify` with the same token returns no session. Manual: open the link twice, and again after sign-out | A07:2025, CWE-294, CWE-384 |
| T-03 | Operator takeover: T-01 applied to an address in `OPERATOR_EMAILS`. That gives the attacker the user list, the operator pages and the payout run. | E | `svc/auth/operator-authority.ts:77-80`; `core/src/http/auth.ts:159` | M | H | Mitigate: fix T-01; also refuse password self-registration for allowlisted addresses, or require GitHub sign-in for operators | Partial: operator rights require `emailVerifiedAt` | Test: re-registering an allowlisted address, then verifying with an earlier link, grants no operator rights | A01:2025, CWE-269 |
| T-04 | A user acts on, or reads, a booking, session, note, notification, slot or payout they are not a party to, by swapping IDs (IDOR) | I, T, E | `svc/bookings/booking.service.ts:468, 490, 575`; `svc/sessions/text-session.service.ts:191-202`; `svc/payments/payment.service.ts:139`; `svc/notifications/notification.service.ts:303, 320`; `svc/availability/slot.service.ts:156` | L | H | Mitigate | Exists: every query is party- or owner-scoped from the session; drafts are hidden from the mentee (`svc/notes/session-note.service.ts:164`) | Integration test with two mentees and two mentors: each identity against the other's booking, session, note, slot and notification ids returns 403 or 404 | A01:2025, API1:2023, CWE-639 |
| T-05 | Missing role check: a mentee or anonymous user reaches mentor or operator functions (`/api/mentors/me/*`, `/api/operator/payouts/run`, `/api/users`, `/admin`) | E | `core/src/http/owned-route.ts`; `app/src/app/api/operator/payouts/run/route.ts:13-14`; `app/src/app/api/users/route.ts` | L | H | Mitigate | Exists: `requireRole` in the route and in the service; operator rights resolved live on every request | Unit tests on each guard (both branches). DAST: every mentor or operator route with no session and with a mentee session returns 401 or 403 | A01:2025, API5:2023, CWE-862 |
| T-06 | Stored XSS through user text (bio, display name, messages, answers, notes) rendered to the other party or to the public | T | `app/src/app/m/`, `app/src/app/sessions/[bookingId]/*-panel.tsx` | L | H | Mitigate | Exists: React escaping, no `dangerouslySetInnerHTML` or markdown renderer, profile links limited to http(s) | SAST rule banning `dangerouslySetInnerHTML` and non-http(s) hrefs; DAST stored-XSS probe on every text field | A05:2025, CWE-79 |
| T-07 | Cross-site request makes a signed-in user book, cancel, post or approve | T | `core/src/http/apiHandler.ts:136-138`; `core/src/http/auth.ts:242` | L | M | Mitigate | Exists: required `x-devmentor-request` header on all non-GET methods except the webhook, plus SameSite=Lax | Unit tests exist. DAST: a form-encoded POST without the header returns 403 | A01:2025, CWE-352 |
| T-08 | Mail flooding: unlimited registrations against one address send one verification email each, burning Resend spend and sender reputation. The resend-per-email policy is defined but not applied. | D | `svc/auth/user.service.ts:503, 518`; `core/src/http/rate-limit.ts:47-53` | H | M | Mitigate: per-email limit on registration and send | Partial: registration limited per IP only (5 per hour) | Unit test: the 4th registration of one email within an hour gets 429 and sends nothing | API4:2023, API6:2023, CWE-770 |
| T-09 | Sign-in availability: six wrong passwords lock any known address out for 15 minutes; a registration flood fills the 2 scrypt slots so users get 503; a wrong `TRUSTED_PROXY_HOPS` turns per-IP limits off (0) or makes them spoofable (too high) | D, S | `core/src/http/rate-limit.ts:161-180`; `core/src/config/env.ts:110, 122`; `svc/auth/user.service.ts:563-577` | M | M | Mitigate: key the per-email limit on email and IP together; warn at boot in production when hops = 0 | Partial: limits are checked before hashing; deploy sets hops = 1 | Unit tests on key selection. Manual: check the client IP the app sees behind the real proxy | A07:2025, API4:2023, CWE-307, CWE-400 |
| T-10 | Account enumeration through registration responses, sign-in timing and the "unverified" message | I | `svc/auth/user.service.ts:192, 203, 219, 535-544`; `svc/auth/password.service.ts:353` | H | L | Accept (documented UX decision) | Documented in code | Note in the pentest brief so it is not re-reported | A07:2025, CWE-204 |
| T-11 | Missing security headers (CSP, `frame-ancestors`, HSTS, `nosniff`): clickjacking of booking, cancellation and approval actions; no XSS backstop | I, T | `app/next.config.ts` (no `headers()`), no middleware | M | M | Mitigate: `headers()` in `next.config.ts` or at the proxy | None in the app; proxy unknown | DAST header scan; unit test on the headers config | A02:2025, CWE-1021, CWE-693 |
| T-12 | `/api/health` gives anonymous callers the raw database error and `NODE_ENV` | I | `app/src/app/api/health/route.ts:16-22`; `db/src/orm.ts:44` | H | L | Mitigate: return `up` or `down` only; log the reason | None | Unit test: a failed DB check puts no `databaseError` in the body | A02:2025, CWE-209 |
| T-13 | Test doubles reach a real deployment. The mock identity ("sign in as anyone") and the mock payment gateway (free bookings, a webhook secret published in the repo) are both allowed whenever `INTEGRATION_TEST_RUN=1`, whatever `NODE_ENV` says. The mock gateway also switches on by itself under `NODE_ENV=development`. The seeder creates `mock-operator@devmentor.test` with a hard-coded password. | S, E | `core/src/config/env.ts:174-218`; `core/src/container/container.ts:118, 211-238`; `db/src/seeders/seed-password.ts:61` | L | H | Mitigate: refuse every test double when `NODE_ENV=production`; refuse to seed in production; never expose `next dev` | Partial: needs explicit flags; the Dockerfile and deploy compose set `NODE_ENV=production` and no flags | Unit test: production env plus each mock flag fails to parse. Review the deploy env | A02:2025, A07:2025, CWE-489, CWE-798 |
| T-14 | OAuth code injection: no PKCE on the GitHub flow | S | `svc/auth/adapters/github-identity.ts:113-140` | L | M | Mitigate: PKCE (S256), with the verifier kept beside the state cookie | Partial: signed 10-minute `state` must match an HttpOnly cookie | Unit test: the token exchange sends a `code_verifier` | A07:2025, CWE-352 |
| T-15 | Repudiation: invites, role grants, payout runs and refunds leave only pino log lines. Price-bound and fee changes keep only the last actor and time (`platform_settings.updated_by_id` / `updated_at`), overwritten by the next save, so their history is still only in pino. Nothing records actor, target and time durably as a history, and the CLI accepts a free-text `--operator` label. | R | `scripts/invite.ts`, `scripts/payouts-run.ts`; `core/src/services/operator/platform-settings.service.ts` (last actor only); no audit entity in `db/src/entities` | M | M | Mitigate: an audit table for privileged and money-moving actions | Partial: structured logs with `userId`; Stripe keeps its own records | Unit test per privileged method: it writes an audit row | A09:2025, CWE-778 |
| T-16 | Money captured with no booking. Opening checkout twice creates two live Stripe sessions and keeps only the last id, so paying the first one ends as `unknown_booking`. Paying after the 30-minute hold lapses (`not_pending`), or paying a different amount (`amount_mismatch`), also captures money. Nothing refunds it automatically. | T, D | `svc/payments/payment.service.ts:146-160, 204-216` | M | H | Mitigate: reuse the open Checkout session (or pass an idempotency key); expire the old session before creating a new one; refund automatically (or queue for review) on `unknown_booking`, `not_pending` and `amount_mismatch` | Partial: the amount mismatch is flagged on the booking; the Checkout expiry equals the hold | Unit tests: a second checkout returns the same session; a late or mismatched payment triggers a refund. Integration test with the mock gateway | A06:2025, API6:2023, CWE-840 |
| T-17 | A booking is confirmed without verified payment: `checkout.session.completed` is accepted without checking `payment_status === 'paid'` or the currency. With delayed payment methods, the session runs before any money arrives. | T | `svc/payments/adapters/stripe-payment-gateway.ts:192-205`; `svc/payments/payment.service.ts:211` | L | H | Mitigate: confirm only when `payment_status` is `paid` and the currency matches the booking; handle `async_payment_succeeded` and `async_payment_failed`, or limit payment methods to cards | Partial: amount checked against `priceCents` | Unit tests: an `unpaid` session and a wrong-currency event do not confirm | A06:2025, CWE-345 |
| T-18 | Forged or replayed payment webhook confirms or refunds a booking. Also: the full rejected payload is logged when the signature fails. | S, T, I | `app/src/app/api/payments/webhook/route.ts:30-50`; `svc/payments/adapters/stripe-payment-gateway.ts:163-171`; `svc/payments/payment.service.ts:188-194` | L | H | Mitigate | Exists: signature verified on the raw body with a 300s tolerance; unique processed-event id inside the confirming transaction; booking matched by Checkout session id, not metadata. Missing: the signature-failure log writes `err` with header and payload | Unit tests exist. Add one: a bad signature logs no payload. DAST: unsigned and replayed events return 400 or `duplicate` | A08:2025, API2:2023, CWE-345, CWE-532 |
| T-19 | Slot hoarding: one mentee account places unlimited 30-minute pending holds and renews them, blocking a mentor's or the whole marketplace's availability. Session lists and the mentor list's slot query are unbounded. | D | `svc/bookings/booking.service.ts:52, 331-363, 466-494`; `svc/mentors/mentor-profile.service.ts:387-394` | H | M | Mitigate: cap concurrent pending holds per mentee (for example 2) and rate-limit booking creation; paginate lists | Partial: holds expire; at most one active booking per slot (unique index) | Unit test: a third concurrent hold gets 429 or 409 | API4:2023, API6:2023, CWE-770 |
| T-20 | A mentor books and pays for their own slot: the mentor still holds the mentee role, and `start()` never compares the slot's owner with the caller. This inflates bookings and future reviews, and lets someone cycle money through their own payouts. | T, E | `svc/bookings/booking.service.ts:320-400`; `svc/auth/user.service.ts:684` | M | M | Mitigate: refuse when `slot.mentorProfile.user.id === session.userId` | None | Unit test: a mentor booking their own slot gets 409 | A06:2025, CWE-840 |
| T-21 | Payout integrity: held and failed payouts are never retried, so mentors go unpaid. A refund after a payout does not reverse the transfer, so the platform loses the mentor's share. Any `charge.refunded` marks the booking fully refunded, including partial or dashboard-issued refunds. The CLI run has no authentication beyond shell access. | T, R | `svc/payments/payout.service.ts:101-117, 135`; `svc/payments/payment.service.ts:302-315`; `scripts/payouts-run.ts` | M | M | Mitigate: retry `held` and `failed` payouts; reverse or hold transfers on refund; record the refunded amount | Partial: one payout per booking (unique index) and the payout id as the Stripe idempotency key, so concurrent runs are safe | Unit tests: a held payout is picked up again; a refund after payout creates a reversal or review item | A06:2025, CWE-840 |
| T-22 | Phishing through platform email: display names (up to 120 characters, any content) are put into booking and notification emails, so a user can make DevMentor's sender deliver their text and links | S | `svc/notifications/notification.service.ts:108-142`; `core/src/validators/auth/register.schema.ts:33-37` | M | M | Mitigate: restrict display names (no URLs or control characters); quote them in templates | Partial: plain text sent through Resend's JSON API, so no header or HTML injection | Unit test: a display name containing a URL is refused | A05:2025, CWE-451 |

## 3. Test scope

| Method | What to try | Threats |
| --- | --- | --- |
| Unit tests (Vitest) | Verification link refused after a re-registration claim; second `verify` issues no session; per-email registration limit; health body without error text; production refuses every mock flag; PKCE verifier sent; audit row per privileged action; repeat checkout reuses the session; late or mismatched payment refunds; `unpaid` or wrong-currency event does not confirm; bad-signature log has no payload; pending-hold cap; self-booking refused; held payout retried; display-name rule | T-01, T-02, T-03, T-08, T-12, T-13, T-14, T-15, T-16, T-17, T-18, T-19, T-20, T-21, T-22 |
| Integration (Testcontainers + agent-browser, mock gateway) | Register, re-register, click the first link. Two mentees and two mentors swap booking, session, note, slot and notification ids. A mentee opens every mentor and operator URL. Checkout twice, then complete the first. | T-01, T-04, T-05, T-16 |
| SAST / lint | Ban `dangerouslySetInnerHTML`, non-http(s) hrefs, raw `fetch` outside `apiCall`, `process.env` under `packages/`, and `csrf: false` outside the webhook route | T-06, T-07, T-18 |
| DAST (no session, then mentee, then mentor, then operator) | Every `/api/*` route with each identity; POST without the CSRF header; unsigned and replayed webhook; security-header scan; health body; stored-XSS probe on every text field | T-05, T-06, T-07, T-11, T-12, T-18 |
| Manual | Open a verification link twice and after sign-out; six failed sign-ins against a test address; client IP behind the proxy; Stripe dashboard payment methods; how production gets Stripe secrets and Connect account ids | T-02, T-09, T-17, T-21 |

**Out of scope:**
- the infrastructure of Stripe, GitHub, Resend and Dokploy
- volumetric DoS and social engineering
- development agent tooling (`.agents/`, `.claude/`)
- production and any shared environment

**Rules of engagement:**
- Local or Testcontainers environment only.
- `PAYMENT_GATEWAY=mock` or Stripe **test mode** keys only; never live keys.
- `MAILER_ADAPTER=log`.
- Synthetic data only: at least two mentors, two mentees and one operator, on
  `@devmentor.test` addresses.
- No testing against real accounts, real inboxes or real cards.

## 4. Did we do a good job?

- [x] Every application in scope has a row in the System profile
- [x] Every entry point and every boundary crossing was walked through all six STRIDE letters
- [x] Every AI component has a Rule of Two verdict (there are none at runtime)
- [x] Every High-impact threat has a mitigation and a verification
- [x] Cross-party (T-04) and cross-role (T-03, T-05) threats are present
- [x] Threat IDs are annotated on the diagram's flows
- [x] Assumptions are marked, not presented as facts
- [x] The document contains no attack instructions, payloads or exploit code
- [x] Out of scope and rules of engagement are written down

**Re-run triggers:**
- a new route or page group
- any change to auth, sessions or roles
- Stripe Connect onboarding
- a new payment method or money flow
- file uploads
- reviews
- any AI feature

## Changelog

- 2026-10-29 Initial model against `origin/master` `99948ec` (22 threats).
  - No control today: T-01, T-02 (account lifecycle), T-20 (self-booking).
  - High impact with only a partial control: T-16, T-17 (payment state).
