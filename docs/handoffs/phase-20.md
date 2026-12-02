# Handoff: Phase 20 (phone alerts on live and a first-time tour)

**Status (1 Dec 2026): built locally on branch `phase-20-alerts-tour`; not pushed, no PR yet, nothing live.** Karlos reviews and merges before anything is released.

## Goal
Get phone alerts working on live, and give every person a short first-time tour of the app.

**Done when:** a real phone gets an alert for a job sent to it, and a new person is shown around the app the first time they sign in on a device.

## What was built

### The tour
- One tour per role: groomer, sales, branch manager and general manager (six steps each). The admin gets none and has no "Show me around" button.
- It shows once per person per device. Who has seen it is kept in `localStorage` under `gb-tours` (a map of staff id to true). A person counts as having seen it once a step has actually been shown, so a tour that found nothing to point at tries again next visit. If storage is unavailable the mark is kept in memory for the session.
- Profile has a "Show me around" button that plays it again.
- Each step points at a button carrying a `data-tour="<id>"` attribute (`TOUR_TARGETS` in `src/lib/tours.ts`). A step that lives on another page goes there first and waits up to 4 seconds for its button; others wait 1.5 seconds. A step with no button is skipped.
- `gb-tour-off` (any value in `localStorage`) stops the tour starting by itself. `playwright.config.ts` sets it so the other end-to-end tests are not covered by a dialog; `e2e/tour.spec.ts` turns auto-start back on.
- Files: `src/components/Tour.tsx` (mounted in `App.tsx`), `src/lib/tours.ts`, their tests, and `e2e/tour.spec.ts`.
- Groomer status step wording matches the name menu (On shift, On break, Off).

### The address fix
- `send-alerts` (`VAPID_SUBJECT`) and `forgot-pin` (`PRODUCTION`) now fall back to `https://ottobay.vercel.app`. The fallback is used only while `APP_URL` is unset.
- To release: redeploy only `send-alerts` and `forgot-pin` (with Karlos's OK). `verify_jwt` must stay false for both. No migration.

## Phone alerts on live
A read-only check on 1 Dec 2026 found:
- Both Vault entries (`send_alerts_url`, `send_alerts_secret`) present and correct.
- The trigger and `pg_net` working: `send-alerts` answers 200.
- `VITE_VAPID_PUBLIC_KEY` present in Vercel Production.
- No device subscribed yet.

**Still to do (Karlos):**
1. Confirm in the Supabase dashboard that the Edge Function secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `ALERTS_SECRET` are set (they cannot be read with the tools).
2. Test on a real phone: turn on alerts in Profile, go On shift, have a manager send a test job with a made-up rego, then cancel it.

**What staff need to know:**
- iPhone and iPad need iOS 16.4 or later and the app added to the Home Screen from Safari.
- Open Profile once on each device to turn alerts on.
- Alerts are per device, and the newest 5 per person are kept.
- Use one address only (ottobay or the old one), or every alert arrives twice.
- No phone alert shows while the app is open in front.
- No alert for booked jobs.
- An alert not delivered within an hour is dropped.

## Open risk
Safari may cancel a push subscription if several pushes arrive while the app is in front without showing a notification (`public/sw.js`). Test on a real iPhone before relying on it.
