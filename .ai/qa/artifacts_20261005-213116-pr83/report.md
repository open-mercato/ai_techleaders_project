## 📸 UI QA evidence — PASS

**Verdict:** ✅ PASS — a paid booking now disables its time on `/m/<slug>` ("Already booked."), the time 30 minutes earlier sells 25 but not 50 minutes, and `/mentor/slots` shows the booked row without a Remove button. One related gap outside this diff is listed below.
**Verified:** `fix/issue-74-stop-offering-booked-slots` @ `4d7da7c`; ephemeral env `http://127.0.0.1:53284` (fresh Postgres, migrated + seeded), roles anonymous visitor / `mock-mentor`, browser `agent-browser` 0.36.0, Europe/Warsaw.
**Test data:** offer-ready `mock-mentor` (PLN 90 / 180); slots 7 Oct 11:30, 12:00, 14:00 and 6 Oct 23:30 (Warsaw); `mock-mentee` booked 12:00 for 25 min, paid via a signed mock-gateway webhook (status `confirmed`).

| # / Priority | Route and action | Expected | Observed | Result / Evidence |
|--------------|------------------|----------|----------|-------------------|
| 1 / P1 | `/m/<slug>` desktop 1440px | 12:00 disabled, "Already booked." | 12:00 disabled with "Already booked."; other times enabled | ✅ [step-01](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-01-mentor-page-booked-slot-desktop.png) |
| 2 / P1 | Choose 11:30 (30 min before booking) | 25 min enabled; 50 min disabled, "Runs into a session that is already booked." | Exactly that | ✅ [step-02](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-02-earlier-slot-50min-blocked-desktop.png) |
| 3 / P1 | Regression: choose 14:00 | Both lengths enabled, no reason | Both enabled, reason gone | ✅ [step-03](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-03-unaffected-slot-both-lengths-desktop.png) |
| 4 / P1 | `/m/<slug>` mobile 375px | Same booked state, no overflow | Same; page width 375px | ✅ [step-04](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-04-mentor-page-booked-slot-mobile.png) |
| 5 / P1 | Mobile: choose 11:30 | 50 min disabled with reason | Same | ✅ [step-05](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-05-earlier-slot-50min-blocked-mobile.png) |
| 6 / P1 | `/mentor/slots` as `mock-mentor`, desktop | Booked row "Booked for 25 minutes", no "Remove time"; unbooked rows "Not booked" + "Remove time" | 12:00 row: "Booked for 25 minutes", empty Actions cell; other 3 rows: "Not booked" + "Remove time" | ✅ [step-06](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-06-mentor-slots-booked-row-desktop.png) |
| 7 / P1 | `/mentor/slots` mobile 375px | Same row states | Same states; the table scrolls sideways inside its region, so Actions and part of the booked chip need a scroll | ✅ [step-07](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-07-mentor-slots-booked-row-mobile.png) |
| 8 / P1 | Negative (API): `DELETE /api/availability/slots/<booked id>` as mentor | Refused, names the session | `409 conflict` "This time is booked for a 25-minute session on Wednesday 7 October 2026 at 10:00 UTC. A booked time cannot be removed." | ✅ (no screenshot, JSON response) |

### 📸 Screenshots
![Public mentor page, desktop: 12:00 disabled with "Already booked."](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-01-mentor-page-booked-slot-desktop.png?raw=true)
![11:30 chosen: 50 minutes disabled, "Runs into a session that is already booked."](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-02-earlier-slot-50min-blocked-desktop.png?raw=true)
![14:00 chosen: both lengths available](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-03-unaffected-slot-both-lengths-desktop.png?raw=true)
![Mobile 375px: booked 12:00 disabled](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-04-mentor-page-booked-slot-mobile.png?raw=true)
![Mobile 375px: 50 minutes disabled after choosing 11:30](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-05-earlier-slot-50min-blocked-mobile.png?raw=true)
![Mentor slots, desktop: booked row without Remove, unbooked rows with Remove](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-06-mentor-slots-booked-row-desktop.png?raw=true)
![Mentor slots, mobile 375px](https://github.com/open-mercato/ai_techleaders_project/blob/qa-evidence-pr-83/pr-83/step-07-mentor-slots-booked-row-mobile.png?raw=true)

### ⚠️ Finding outside this diff
The read-only **Available times** list higher on `/m/<slug>` (`SlotTime` in `@devmentor/ui`) still labels the booked 12:00 as green **"Available"** (visible in step-01/02), while the booking panel below says "Already booked." Issue #74's story text says a booked slot stops being offered; the panel is right, the list contradicts it. Worth a follow-up issue rather than blocking this PR, since #74's acceptance criteria target the panel and the owner table.

### ⚠️ Not exercised
- A genuine concurrent race (two mentees on one time) — covered only by unit/integration tests.
- Images are on the `qa-evidence-pr-83` branch of a private repo, so inline rendering needs a signed-in viewer; local copies: `.ai/qa/artifacts_20261005-213116-pr83/`.
