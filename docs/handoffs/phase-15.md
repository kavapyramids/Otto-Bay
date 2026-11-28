# Handoff: Phase 15 (feedback)

**Status: merged and live (28 Nov 2026)**: PR #30 (`1ae7905`) and PR #31 (`f260dbb`); see "Phase 15 done" at the bottom. Started 28 Nov 2026. Loop rules: `loop-phases-12-19.md`, `loop-advisor-fable.md`.

## Goal
Anyone signed in sends feedback (a bug, a change, something they dislike or like) from the name menu, and Karlos reads and answers it through the admin login.

**Done when:** a staff member sends feedback, the admin login replies in the app, and the sender sees the reply. (Built and proved in `e2e/feedback.spec.ts` in demo mode, and in `supabase/tests/feedback.test.sql` on the local stack.)

## What was built
- **Send feedback** is in the name menu (top right) for everyone, and opens `/feedback`. One box (1 to 1000 characters, with a live count), an optional type picker (**Bug**, **Idea** or **Like**, or none), and a **Keep it anonymous** tick. The sender gets one thank-you whichever way they sent it.
- **The inbox** is `/feedback/inbox`, with a **Feedback inbox** link in the name menu for the admin login only. A reader sees everything: the type, the status, the sender's name (or "Anonymous"), the day, and the replies. Unanswered named feedback comes first, then newest day first. A reader can **reply** to named feedback and set its status to **Received**, **Working on it** or **Fixed** (on named or anonymous feedback). The inbox says "Anonymous feedback shows here the day after it's sent."
- **My feedback** is a section on Profile (`MyFeedback.tsx`): the sender's own named feedback, its status and the replies. A small teal **dot on the name menu** shows while a reply is unseen; opening My feedback marks the replies seen.
- **Readers: the admin login only.** No personal login reads feedback. `private.feedback_readers` stays in the database, empty and unused (nobody is added; the migration and its pgTAP checks are unchanged). The database decides (`public.can_read_feedback()`: an active admin, or an active reader from that empty list, on a live session); the app only hides what the database would refuse. In demo mode only the demo admin reads feedback. The admin's name shows as "Karlos (KP)", as everywhere else.
- **No push, no email, no deletion, no Realtime.** Feedback is not in the `supabase_realtime` publication (the app loads it when a page opens or after an action), is not touched by Reset demo data (real feedback stays while demo mode is on), and nothing can delete or hide a row from the app.
- **The data layer** has a Supabase version and a demo version (`demoStore.ts`, `supabaseStore.ts`, `feedbackRows.ts`, `lib/feedbackSignals.ts` for the dot). The rules and words live in `src/domain/feedback.ts`.

## Decisions
**Karlos, 26 Nov 2026:**
- **Feedback** goes in the top-right name menu.
- ~~Only Karlos and Eyad read it; Eyad's reader right is a flag.~~ Replaced on 28 Nov (below).
- **Name or anonymous:** the sender's name is shown, or they tick "Keep it anonymous". His wording for the form was: "We can't reply to anonymous feedback, but we'll still read it and fix it."
- **Replies** to named feedback, for example "We've fixed your bug, please let us know." In the app first ("My feedback" on Profile, with Received, Working on it or Fixed, and a dot on the name menu). Email copies once the domain and Resend exist.
- The form and the inbox ship together (moved out of Phase 12 on 26 Nov).

**Karlos, 28 Nov 2026:**
- An **optional type picker**: Bug, Idea or Like.
- Readers can **reply to named feedback** (confirmed).
- **Only the admin login reads feedback** (replaces the 26 Nov note above). Karlos, in his words: Eyad, as a user, should just have the groomer permissions; he will have the admin login as a separate account, so signed in as Eyad he is a groomer on the normal permissions, and signed in as admin he sees feedback. "Please don't give him any more permissions than his normal." So no personal login is ever a reader. The reader-list mechanism stays in the database, empty and unused, and the manager refusal for reader logins (only the admin resets a reader's PIN or sets their work email) is therefore dormant. The demo store no longer has any reader list or reader-login rule.

**Wording note.** Karlos's 26 Nov sentence was extended for honesty, because "anonymous" cannot promise more than the system does. The form now says (`ANONYMOUS_NOTICE` in `src/domain/feedback.ts`): "Anonymous feedback is saved without your name or the time, only the day. We can't reply to it, but we'll still read it and fix it. If very few people used the app that day, or your words give you away, people may still guess it was you. The people who run Ottobay's servers could still work out when it was sent and who sent it." Karlos has not been shown this exact sentence yet; it keeps his two clauses and adds the rest.

**Advisor defaults built and awaiting Karlos's word.** The first two are marked `ADVISOR DEFAULT` in the migration and can be removed as the comments there describe:
- **Anonymous feedback reaches readers from the next yard day.** Without this, a reader watching the inbox (or refreshing it) could time an anonymous row to the minute. `reply_feedback` and `set_feedback_status` treat such a row as "Unknown feedback." until then, the same as the inbox. To undo: remove the three marked lines (one each in `feedback_items`, `reply_feedback` and `set_feedback_status`).
- **A manager or general manager cannot reset a feedback reader's PIN or change their work email** (dormant while the reader list is empty; the same words as the admin refusal; `log_pin_reset` and `set_work_email` each gained four marked lines). Without this, a manager could take over a reader's login and read everything. A reader still changes their own PIN with Change PIN, sets their own work email under the ordinary rules (a general manager can), and Forgot PIN works with the work email they have. The check runs after the rank checks, so someone who could not manage that person anyway gets the ordinary refusal and does not learn that they read feedback. To undo: remove the four marked lines from each function.
- **The sender cannot answer a reply** (replies go one way; they send new feedback instead).
- **Named sends are limited to 10 per person per yard day** (counted from the feedback rows themselves). **Anonymous sends are limited to 50 per yard day for the whole shop**, held as a day and a count with no person in it.
- **One identical confirmation** for named and anonymous sends, so the next person at a shared iPad cannot tell which it was.

## The migration
`supabase/migrations/20261206000000_feedback.sql`. Not written to be run twice. It adds:
- types `public.feedback_kind` (bug, idea, like) and `public.feedback_status` (received, working, fixed);
- `public.feedback` (random v4 id, body, optional kind, `staff_id` null for anonymous, status, `created_on` the yard day, `created_at` the time for named feedback only, with a check that the sender and the time are both present or both null) and `public.feedback_replies` (cascade on delete, `seen_at` null until the sender has seen it);
- `private.feedback_readers` (the reader list) and `private.feedback_anonymous_sends` (the shop's day and count);
- row-level security on all four with **no policies, and no select granted** to signed-in users or signed-out callers (the service role keeps select only, for a later email function: no insert, update, delete, truncate, references or trigger). So nobody signed in can read the tables, system columns (`xmin`, `ctid`) or the order rows are stored in;
- `private.clean_feedback_text` (trims blank and invisible characters off both ends and leaves the middle alone, refuses blank text and over 1000 characters, and refuses input over 16000 bytes before the regex runs);
- seven functions for signed-in staff only: `can_read_feedback`, `send_feedback` (returns the new id for named feedback and null for anonymous), `reply_feedback`, `set_feedback_status`, `mark_feedback_seen`, and the two read functions **`feedback_items(p_mine)`** and **`feedback_reply_items(p_mine)`**, which are the only way to read feedback and always return a full order (the last tie-break is the random id, never storage order). Anyone asking for all of it who is not a reader gets only their own, and `p_mine` null reads like true (only your own);
- replaced `set_work_email` and `log_pin_reset` (bodies are the latest ones from `20261204000000_email_sign_in_code.sql` with only the marked reader lines added; grants kept).

`supabase/tests/feedback.test.sql` holds the pgTAP checks (788 across the four files on the local stack, most of them in that file).

## What "anonymous" means, and does not mean
Say this plainly to anyone who asks, and do not promise more.
- **It does** hide the sender from other staff, and from readers using the app or the API. An anonymous row has no sender and no time, only the yard day, and `send_feedback` returns no id for it.
- **It never hides the day.** And in a small team the day or the words can give someone away; the form says so.
- **It does not hide the sender from anyone with database or dashboard access.** The platform's API logs record which login called the send function and when, and backups keep order. For the dashboard owner, anonymity relies on not looking.
- **No one may query logs or system columns to identify a sender.** That includes Karlos, a worker, a reviewer or a future session. This is also a rule in `CLAUDE.md`.

## Known limits (accepted, not bugs)
- **The admin login does not exist on live yet** (Karlos has to run `scripts/create-admin.mjs --new` himself). Until it does, nobody can read feedback on live, so feedback sent there sits unread.
- **Anyone with database, dashboard, service-role or backup access** can recover the order anonymous rows were sent in and, from the platform's logs, probably the sender. Anonymity holds for readers using the app or the API, not for them.
- **One person can use up the shop's 50 anonymous sends** for the day, and so learn a count (how many anonymous sends the shop made that day before theirs were refused). Named sends still work.
- **A send that runs across yard midnight** appears a few milliseconds late: it is stored with the yard day it started on, which has just ended, so readers can see it a few milliseconds after it was sent instead of the next day.
- **Feedback cannot be deleted or hidden** except by direct SQL.
- Replies and feedback are read when a page opens or after an action, not live.
- Anonymous feedback shows to readers only from the next yard day.
- **The migration was made pure ASCII before release** (PR #31 finished this). The release tool cannot carry literal invisible characters (six of those typed into the `clean_feedback_text` regex arrived as plain spaces), so the regex now uses `\uXXXX` escapes; the same 63 code points are trimmed as before (proved over U+0001 to U+2FFFF and pinned in `feedback.test.sql`). Future migrations must be ASCII, with escapes for special characters.

## Reviews
Code, security and database reviews ran on the branch: **no critical issues**. Fixed:
- **High:** a reader could place an anonymous row in time from the order rows came back in. Reads now go only through `feedback_items` and `feedback_reply_items` with a fixed order; direct table reads are blocked.
- **High:** a reader could time an anonymous row by refreshing the inbox. Anonymous rows now show from the next yard day.
- **High:** a manager could take over a reader's login. Only the admin resets a reader's PIN or sets their work email.
- **Medium:** a per-person counter linked a person to their latest anonymous send (replaced by the shop-wide day count); the demo store's stored order; a wrong link after an anonymous send (named and anonymous sends now end the same way); reply dates shown in UTC rather than the yard's day.

**Second review** of these fixes: **no critical or high issue for ordinary sessions**. Small fixes made:
- A general manager who is a reader can set their own work email again (the reader rule now skips your own login).
- The reader rule runs after the rank checks in `log_pin_reset` and `set_work_email`, so it never tells an outranked caller who reads feedback.
- `reply_feedback` and `set_feedback_status` treat an anonymous row readers can't see yet as "Unknown feedback.", like the inbox.
- The service role reads the feedback tables and writes nothing.
- The anonymous notice now also says the people who run the servers could still work out when it was sent and who sent it.
- Wording: text cleaning trims invisible characters off both ends (it never removed them from the middle).
- More pgTAP: the admin also doesn't see today's anonymous rows; `p_mine` null reads like true.

## Checks (after the admin-only reader change)
- `npm run test`: 781 unit tests pass, also with the time zone set to UTC.
- `npm run test:e2e`: 121 passed, 5 skipped (one phone run of the car history test timed out under load and passed when `e2e/history.spec.ts` was re-run alone).
- `npm run typecheck`, `npm run lint` (0 errors, the 2 known warnings in `src/state.tsx`) and `npm run build`: clean.
- pgTAP: 788 checks across 4 files, on a local database rebuilt from scratch.

## Live steps for release (all done on 28 Nov 2026 except the admin login, which is Karlos's; see "Phase 15 done")
Each needs Karlos's OK by name, in this order, after the PR is merged. An opus worker does each through the Supabase and Vercel connectors, never the CLIs. **No Edge Function changes in this phase.**
1. **Read-only pre-check of live.** Migration history ends at `booked_jobs`; there is no `public.feedback`; the private helpers exist (`private.caller`, `private.is_staff`, `private.yard_today`, `private.session_live`); the `supabase_realtime` publication is not for all tables. Stop if any of that differs.
2. **Apply the migration** `20261206000000_feedback.sql` at a quiet time, from an LF copy of the file (live version numbers differ from the repo file names). Confirm the recorded version afterwards.
3. **Post-check grants:** no select on the four tables for signed-in or signed-out callers; the service role has select only on `public.feedback` and `public.feedback_replies`; the seven functions execute for signed-in staff only; `private.clean_feedback_text` is not callable from the API.
4. **The admin login must exist on live before anyone can read feedback there.** Karlos runs `scripts/create-admin.mjs --new` himself. There is **no add-reader step**: `private.feedback_readers` stays empty.
5. **Production deploy of `main`** through the Vercel API as `kavapyramids`, after the migration (the new app expects the functions).
6. **Check** `/`, `/office`, `/groomer`, `/calendar` and `/feedback` load.
7. **Ask everyone to reload open tabs.**

Live data is real and demo mode is still on: never press "Reset demo data" and never run `check-live.mjs`.

## Still open
- **Open question for Karlos: one shared admin login or a separate admin login each?** One shared login is simplest, but replies show as "Karlos (KP)" whoever wrote them. Separate admin logins show who replied. Eyad would still be a plain groomer under his own name either way.
- Karlos's stop point has passed: PR #30 was merged and released on 28 Nov.
- **Open question for Karlos: replying to the sender's work email.** Today a reply is in the app only. Either leave it so for now, or build the email copy now and keep it switched off until the Resend secrets exist (as Forgot PIN is). Karlos asked about it on 28 Nov and has not decided.
- **Advisor defaults** (above) shipped and Karlos has been shown them, but has not explicitly confirmed them, especially the next-day anonymous rule, which changes how the inbox behaves (the reader-login rule is dormant while the reader list is empty).
- **Karlos's exact approval** of the anonymous wording on the form (it shipped as written above).

## Phase 15 done (live 28 Nov 2026)
- **Merged:** PR #30 "PR #30 - Phase 15: feedback" (`1ae7905`) and PR #31 "PR #31 - Fix: feedback migration in plain text" (`f260dbb`). CI passed on `main` for both.
- **Live steps, each with Karlos's OK:** migration `feedback` applied once through the Supabase connector, recorded on live as version 20261128081627. Production deployment `dpl_2gPn6PegSosYYH2ikSibDcz55tWv` of `main` at `f260dbb` serves both addresses; `/`, `/office`, `/groomer`, `/calendar` and `/feedback` returned 200 on both. No Edge Function was deployed, no login was created and no live data was written: `private.feedback_readers` and `public.feedback` have 0 rows.
- **The migration text on live versus the repo.** The release tool could not carry the migration file byte for byte: on the first attempt literal invisible characters were turned into plain spaces, and on the second `\uXXXX` escapes were decoded back into the characters. What was applied is, byte for byte, the migration as merged in PR #30 (MD5 `de9e2043ecf9db98d8730b002798b44f`, 18660 bytes), checked by fingerprint before applying and in the stored statement afterwards. The repo file on `main` is the escaped ASCII form (MD5 `76781da28388d3161210690152dada6b`, 18786 bytes). The two differ in text, not in behaviour: on live the function trims exactly 63 code points over U+0001 to U+2FFFF, the same set proved on the local stack, and spot checks passed. The lesson is now in `CLAUDE.md`: compare an MD5 and byte length of what the database receives with the repo file before applying any migration through the connector.
- **Karlos's decision, 28 Nov:** only the admin login reads feedback. No personal login gets the reader right, and Eyad's own login stays a plain groomer (he uses the admin login). The reader list is empty and unused. Until Karlos creates the admin login on live (he runs `scripts/create-admin.mjs --new` himself), nobody can read feedback there and anything sent sits unread. Staff must reload open tabs.
- **Advisor defaults that shipped** (Karlos has been shown them but has not explicitly confirmed them): anonymous feedback shows to readers from the next yard day; the extended anonymous notice (`ANONYMOUS_NOTICE` in `src/domain/feedback.ts`); replies in the app only (emailing a reply to the sender's work email is not built); named sends 10 a day per person, anonymous 50 a day for the shop. Open question: one shared admin login or one each.
- **Final checks:** 781 unit tests; 121 end-to-end tests passed, 5 skipped; 788 pgTAP checks.
- **Next:** Phase 16 (a photo on a car note, built in full but switched off until the paid plan).
