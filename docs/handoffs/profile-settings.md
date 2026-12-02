# Profile settings (branch `profile-settings`)

Front end only. No migration, no Edge Function, no `sw.js`, no localStorage key changed. Merged and live 2 Dec 2026 (PR #44; see "Phase 21 done" at the bottom).

## What changed
- `/profile` is a layout (`src/pages/profile/ProfileLayout.tsx`) with four pages: Profile (`/profile`), Settings, Feedback, About. The existing code was moved, not rewritten: `YouPage` (details, `ChangePin`), `SettingsPage` (Alerts with the same email-switch rules, Appearance, Tutorial), `FeedbackPage` (`Feedback.tsx` form plus `MyFeedback`), `AboutPage`.
- Laptop (`sm` and up): left nav (`<nav aria-label="Profile">`, `aria-current="page"`), Sign out set apart under it. Phone: `/profile` is a list of four rows (min 64px), Sign out under the list, each page has a "Profile" back link.
- Name menu: status buttons, Profile, Settings, divider, Sign out; Feedback inbox for readers. "Send feedback" removed. The Feedback nav item and phone row carry the new-reply dot.
- About reads the version from `package.json` (major.minor, "0.2") through `define` in `vite.config.ts` (`__APP_VERSION__`).
- Signed-out deep link: `App.tsx` passes the asked-for address to `/` in router state, `Home.tsx` returns there after sign-in if `safeReturnPath` (`src/lib/returnPath.ts`) accepts it. Not carried after a deliberate sign-out.
- Old links: `src/lib/profileLinks.ts` maps `#my-feedback`, `#alerts`, `#appearance`, `#tour`; `/feedback` and `/pin` are `Navigate`s in `main.tsx`.

## Decisions (change any of these if you want)
- Profile's own page on a phone is `/profile/you` (the list needs `/profile`); on a laptop `/you` redirects to `/profile`.
- The old "Send feedback" link inside My feedback was removed (the form is on the same page now).
- Section headings: "Tutorial" (was "Tour"), "You" id is now `you` (the old `about` id is now the About page's card).
- The Staff page's own-row "Change PIN" link shows only for PIN sign-ins (it did nothing in the demo before). The demo's Profile has no Change PIN card.
- The page h1 is the page name everywhere (Profile, Settings, Feedback, About), matching the tab title; card titles are h2.
- The Settings page shows a Try again line if your work email can't load (the email switch needs it).

## How to test
- `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm run test:e2e`.
- By hand (demo): sign in as Rosie, open the name menu, Profile, then each page; resize to phone width; open `/feedback`, `/pin`, `/profile#alerts` while signed out and sign in; open `/yards?car=GBA303` signed out, sign in, you land on the car.
- Specs: `e2e/profile-pages.spec.ts` (new), `profile.spec.ts`, `feedback.spec.ts`, `tour.spec.ts`; unit: `src/pages/profile/*.test.tsx`, `src/lib/returnPath.test.ts`, `src/lib/profileLinks.test.ts`.

## Review fixes
- `safeReturnPath` normalises before comparing (decode, lower-case, strip trailing slashes) and refuses a decode error, dot segments (`/.//evil`) and any whitespace or control character raw or encoded. Encoded `%2F` and `%5C` are kept (they stay inside the path). The reset-pin route is `caseSensitive`.
- `src/lib/sessionEnded.ts`: a `sessionStorage` flag set when a session ends (App watches `me` go null) and cleared by the next sign-in; while it is set, no return address is saved.
- `src/routes.tsx` is now the one route table (main.tsx and the tests use it); `src/routeTestKit.tsx` renders it on a fake backend.
- Profile layout loads the unseen count once and passes it down by Outlet context; focus moves to the h1 on a page change (not on first draw or a `#section` link).
- About's help line shows for groomers and sales only.

## Phase 21 done (2 Dec 2026)
- PR #44 ("Phase 21: Profile area with Settings, Feedback and About") merged into `main` as `b64f2fa` on 2 Dec 2026.
- Front end only: no migration, no Edge Function change, no new secrets.
- Live in the same go-live as Phase 22 (2 Dec 2026, from 8:20 pm NZDT): one production deployment of `main` at `ebac8db`. Details in `alert-settings.md`.
