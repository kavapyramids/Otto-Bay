# Future ideas (proposals, not scheduled)

Written 28 Nov 2026. Karlos gave these three ideas and said plainly they are for later: "these are features that we can just add on later. We don't have to do it right now."

**Nothing here is scheduled, decided or approved.** Each idea is a proposal in Karlos's meaning. Anything marked "Advisor and worker notes" is a suggestion from the advisor and the worker who wrote this file, not a decision. No existing phase (14 to 19) is changed by this file.

**Update 29 Nov 2026:** still nothing here is scheduled. Karlos asked to be reminded to add everyone's work emails before the onboarding phase; clearing everyone's PINs happens only at that phase's release, with his OK by name. There is one admin login (a single super admin known only to Karlos and Eyad), set up by hand in the database, outside the email flow. The three ideas (first sign-in by emailed code then "create a PIN you'll remember", the walkthrough guide, the chatbot with text first and voice later) are unchanged.

Today's sign-in, for reference: PIN only; work email and PIN; an emailed 8-number one-time code (live but sends nothing until the email secrets are set); Forgot PIN; the Staff page and `manage-staff`; and a PIN-only admin role with no work email. See `email-code-sign-in.md`, `phase-13.md` and `CLAUDE.md`.

---

## Idea 1: first-time sign-in by work email (onboarding)

Karlos's 3 Dec 2026 request and the open questions are in `session-notes.md`, section "Karlos, 3 Dec 2026".

**Remind Karlos to add everyone's work emails before this phase is released.**

### What Karlos described
Clear everyone's PINs and put in everyone's work email. A client gives the list of staff work emails and they are loaded into the database. A person chooses to log in with email. The app sees it is their first time and sends a verification code to their work email. They enter it and are taken to a screen that says it's their first time logging in and asks them to create a PIN they'll remember. After that, the next page is the walkthrough guide (idea 2).

(Karlos's "creating a new email" at the PIN step meant creating a PIN: confirmed, see the answers below.)

### Karlos's answers (28 Nov 2026)
- **First login, confirmed.** On a person's first ever login they choose log in with email, get a verification code by email and enter it. Once it is accepted they go to "It's your first time logging in, please create a new PIN that you can remember." So "creating a new email" meant creating a PIN.
- **Admin logins** are set up by hand in the database, behind the scenes, when it is discussed with the client. Only admin logins are done that way. They are not part of the email flow.
- **Everyone else (the client's staff)** first log in with their work email. Karlos and Eyad load those work emails into the database by hand. So every non-admin user has a work email. Advisor's reading, not Karlos's words: there is no separate path for people without one unless Karlos says so later.
- **PINs.** Karlos is happy for everyone's PIN to be cleared, so people exist as users without a PIN and he adds their work emails later.
  - **Advisor's note:** this has NOT been done and must not be done until the first-login flow is built and emails are switched on. Today a login with no PIN and no working email flow cannot sign in at all, and live data is real. Clearing PINs is a live-data step and needs Karlos's OK by name at that phase's release.
  - **Timing is still open:** at the onboarding phase's release (advisor's recommendation) or sooner.

### Advisor and worker notes

**What already exists that this builds on**
- The emailed one-time code (`send_code` and `code_sign_in` in `forgot-pin`, `private.sign_in_codes`, 8 numbers, 10 minutes, 3 wrong tries). The code half of this flow is built.
- Work emails (`staff_emails`), the Staff page and `manage-staff` (add, change, turn off, reset). Loading a client's list is an extension of this.
- Change PIN on Profile and the PIN rules in `_shared/guard.ts` (8 numbers for new PINs, weak PINs refused, `PIN_PEPPER` turns the PIN into the Auth password).
- Forgot PIN's single-use reset link already lets a person set a new PIN from an email, so "set a first PIN after proving the mailbox" has a close model.

**What it would need**
- Emails working first: `groomersbay.com` (or the Ottobay sending domain) verified in Resend and the secrets `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` set. Until then nothing can be sent and the whole flow is dead.
- Database: a way to know "first time" and a way to let a person without a PIN get one. Likely a marker on the login (for example no PIN set yet, or a "needs first PIN" flag) and a function that accepts a verified code and sets the first PIN in one step. Needs its own migration and pgTAP tests.
- Edge Function: the code sign-in path would hand back a "set your first PIN" state instead of a normal session, or issue a short-lived session limited to setting the PIN. Shares the existing limits and robot check.
- Screens: the first-time PIN screen (PIN typed twice, same weak-PIN rules), then a hand-off to the walkthrough.
- A bulk load of work emails for a client (Staff page import, or a script run by Karlos). Karlos signs in and runs anything that touches PINs himself, as for `create-admin.mjs`.
- Cost: no new service. Uses Resend, which is already planned. Volume is small (one code per person at rollout).

**Main risks and questions it forces**
- **Mailbox equals account.** Whoever reads a work mailbox can become that person. Already accepted for codes (see `email-code-sign-in.md`, "Accepted risks"). Onboarding makes it sharper because the code now also sets the PIN, so a shared or forwarded inbox would let someone else claim the account first. Each work email must be a mailbox only that person reads.
- **How "first time" is known.** Options are a "no PIN yet" state, or an explicit "invited, not yet joined" state set when the email is loaded. The second is clearer and lets Tracy or RJ see who has not joined. Must be decided before building.
- **Clearing everyone's PINs.** This locks out everyone until they onboard, including people at the yard. It should happen per client, only after emails are proven working, and never on the admin. Clearing is a live action on real data and needs Karlos's OK by name.
- **The admin** is PIN only with no work email and no code, by Karlos's earlier decision. It would stay out of this flow entirely.
- **People with no work email** (cannot onboard this way). They would keep PIN-only sign-in, set by Tracy or RJ on the Staff page, or the client must give them an address.
- **PIN-only sign-in at the yard** (shared iPad, many people, one address). That path would stay as is. Question is whether a person who has onboarded by email can still use PIN-only afterwards (the current design says yes).
- **Rate limits.** Sending the first code uses the same shared budgets as Forgot PIN and codes (3 an hour per work email, 50 emails a day for the shop). A whole staff onboarding on one day could hit the shop cap.

**Open questions for Karlos**
1. How is "first time" known in the database? (a) A login with a work email and no PIN set. (b) A login marked "invited" when the email is loaded, flipped when they finish. (c) Another way you prefer.
2. When are PINs cleared? (a) At the onboarding phase's release (advisor's recommendation). (b) Sooner. (c) Per person as they are invited.
3. After onboarding, may a person still sign in with PIN only at the yard? (a) Yes, as today. (b) Only with work email and PIN. (c) Decide per client.

**Answered by Karlos (28 Nov 2026):** the first-login flow, "creating a new email" meaning a PIN, admin logins set up by hand, every other user having a work email loaded by Karlos and Eyad, and being happy for PINs to be cleared (timing still open above).

**Suggested place (suggestion only)**
Advisor's view: ideas 1 and 2 belong together as one onboarding phase, before the first real client is rolled out and after emails are switched on. Reason: onboarding needs working email to function, and a client's first day is when a guided tour is most useful. This would sit after Phase 19 or between Phase 17 and 19 only if the client rollout comes sooner than the native apps; Karlos to decide. Existing phases do not cover it. Phase 17 (clean-up) and the live email switch-on are prerequisites in spirit, but neither builds first-time sign-in.

---

## Idea 2: walkthrough guide for a first-time user

### What Karlos described
A short guided tour of the whole app for a new user: what to use and how, how to add jobs, clear jobs, read cars and number plates (regos), and see what has been done. It follows the first sign-in in idea 1.

### Advisor and worker notes

**What already exists that this builds on**
- Phase 9 made the app easier to understand for a first-time user (layout, navigation, wording; findings in `phase-9-critique.md`). That improved the screens but did not add a tour, so there is no existing tour.
- The role rules (groomer, office, managers, admin) already decide which tabs and buttons each person sees, so a tour can read the person's role.
- `Fold.tsx` and `localStorage` already keep per-device choices; Profile already holds personal settings.
- The brand guide (`docs/brand/brand-guide.md`) sets the look and voice for the screens.

**What it would need**
- Screens only, in the simplest form: a short stepped overlay or a few pages, with a "Skip" and a way to reopen it from Profile or the name menu.
- Content per role: groomers, office and managers see different things. Wording follows the brand voice and uses made-up regos and first names only.
- Somewhere to remember "tour seen": a flag on the person's profile is more reliable than `localStorage`, which is per device and the yard shares iPads. This is a small database change.
- Outside services and cost: none required. Optional: a tour library, but plain components would do and avoid a new dependency.

**Main risks**
- A tour that goes stale as the app changes (Phase 14 calendar, 15 feedback and 16 photos will all add screens). Better built after those, or kept short and reviewed each phase.
- Shared iPads: if "seen" is only stored on the device, each new person on that iPad may be skipped or re-shown. Store it per person.
- Too long a tour gets skipped. Keep it short, with the first-job steps first.

**Open questions for Karlos**
1. Format: (a) a stepped pop-up tour over the real screens. (b) A few full-page slides after PIN setup. (c) A short video or animated guide.
2. Different tours per role? (a) Yes, one per role. (b) One tour for everyone. (c) One tour plus a short role-specific part.
3. Can people reopen it later? (a) Yes, from Profile. (b) Only once. (c) Yes, plus a help button on each tab.

**Suggested place (suggestion only)**
Together with idea 1 as one onboarding phase (see above). Alternative: the tour could be built on its own earlier, since it needs no email, and shown to every new login on first PIN sign-in. Existing phases do not cover it; Phase 9 only laid groundwork.

---

## Idea 3: an assistant (chatbot first, voice later)

### What Karlos described
Start with a chatbot in the corner; voice comes later. The person tells it something like "I moved this car there at this time" and it fills out the whole form for them. When it is time to check the job off, it shows a review of what was done and moved. The person taps OK or confirm, and the app then records it (for example the car shows as groomed).

### Advisor and worker notes

**What already exists that this builds on**
- The forms and write functions already enforce the rules in the database: the queue, lock, claim and permission rules (`src/domain/`, plan section 2, `claim_task`, `start_task` and others). The assistant must go through these functions, not around them. It should call the same ones a person's tap would.
- The `DataStore` interface (`src/data/`) is the one place the app writes, so an assistant can sit in front of it and propose a filled-in form.
- Row-level security and `is_staff()`, `caller()` and `my_role()` already limit what each signed-in person can do; an assistant acting as the person inherits exactly that.
- The Edge Function pattern (`supabase/functions/`, secrets by name only in `CLAUDE.md`) is where an AI key would live.
- Car and rego search helpers in `src/lib/` and `src/domain/car.ts` can resolve "this car" to a real record.

**What it would need**
- A chat panel in the corner (screen), with a clear "I will not do anything until you confirm" feel.
- An Edge Function that receives the person's message, calls an AI service with a fixed list of allowed actions, and returns a proposed form (structured fields), never a write.
- A confirmation step: the app shows a review (car, from where to where, time, who) and the person taps OK. Only then does the app call the normal write function as that person.
- A secret for the AI service key, held only in an Edge Function secret (never in the repo, the app or Vercel public variables).
- Limits: per-person and per-shop request budgets, a robot check, and logging each proposal and confirmation. Likely a migration for a small log table.
- Voice later: speech to text (browser or a paid service), with the same confirm step. Out of scope for the first version.
- Outside services and cost: an AI service with a running cost per use. Cost scales with how often people talk to it and how much car and staff data is sent with each message. Karlos should set a monthly cap and know the cost before switching it on. A figure is not stated here because it depends on the service and model chosen.

**Main risks**
- **Every action confirmed by the person before anything is written.** No silent writes. If the assistant mishears a rego or a bay, the review screen is the safety net, so it must be clear and easy to correct.
- **Same database rules as the forms.** The assistant never gets a service role or its own powers. If a groomer is not allowed to do something by tapping, the assistant cannot do it for them.
- **Live data is real.** Cars, jobs and layouts on live are real work; a wrong move recorded as done affects the board and history. Testing must use the local stack or the demo, not live.
- **What gets sent to the AI service.** Send the minimum: the message, the person's role, and only the cars and bays needed to resolve it. Keep staff names to first names, and never customer names or phone numbers (NZ Privacy Act 2020; the app holds none by design). Karlos should decide whether free-text notes may be sent, since they can contain things people type.
- **Prompt injection.** Text in car notes or job notes is data, not instructions. The assistant must not act on it.
- **Voice later** adds a microphone permission and, on shared iPads, a risk of picking up other people's speech.
- **Cost surprises** from heavy use. A hard cap and a clear "assistant is paused" state are needed.

**Open questions for Karlos**
1. What may the assistant do at first? (a) Only fill the Send a job form. (b) Fill forms and move cars on the map. (c) Everything a groomer can do, including checking jobs off.
2. Who can use it? (a) Everyone signed in. (b) Groomers only. (c) Managers and admin first, as a trial.
3. Which AI service and monthly cap? (a) The cheapest that works, small cap. (b) A better one with a larger cap. (c) Karlos decides after seeing a cost estimate.
4. May free-text notes be sent to the AI service? (a) No, structured fields only. (b) Yes, with a warning. (c) Only the current job's note.

**Suggested place (suggestion only)**
Advisor's view: after Phase 19 and the clean-up week, as its own phase, chatbot first and voice as a separate later step. Reason: it depends on stable forms and rules (Phases 14 to 17 change several), needs a paid AI service and an ongoing cost, and carries the most risk if it writes wrongly. Existing phases do not cover any part of it; Phase 15 (feedback) and Phase 16 (photos) are unrelated.

## Email from an Ottobay address (Karlos, 1 Dec 2026: later down the line)
Karlos has signed up to Resend and wants emails (reset links, sign-in codes, ready emails) sent from an Ottobay address, with replies forwarded to their Gmail. He owns no domain yet, so this is parked. Buying a domain is the first step and is Karlos's call. Then: add the domain to Resend and its DNS records, set `RESEND_API_KEY`, `EMAIL_FROM` (an Ottobay sender) and `APP_URL`, and forward replies to Gmail (for example with Cloudflare Email Routing). Replying to feedback by email stays parked for the same reason. Until then no emails are sent and Forgot PIN says to ask Tracy or RJ.
