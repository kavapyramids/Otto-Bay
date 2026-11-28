# Ottobay rebrand Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Groomers Bay becomes Ottobay: new name, teal colours, new type and the Window line logo, in two PRs.

**Architecture:** PR 1 (`docs/ottobay-brand`) adds the brand kit only: guide, `tokens.json`, SVG and PNG logo files. PR 2 (`feat/ottobay-app`, branched from PR 1) swaps the app's `@theme` tokens, sorts every `red` use into `brand` or `alert`, changes the fonts and every visible "Groomers Bay".

**Tech Stack:** Tailwind 4 `@theme` tokens in `src/index.css`, Google Fonts, Playwright (PNG export and e2e), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-ottobay-rebrand-design.md`

## Global Constraints

- Colour values exactly as the spec's token table. Dark `on-brand` is #04262A (dark text on dark-mode buttons).
- Fonts: Outfit (display, 600/700), Inter (sans, 400/600), JetBrains Mono (mono, 500/600).
- "Ottobay" in sentences; the logo is lower case. Never "OttoBay", "Otto Bay" or "OTTOBAY".
- Not renamed: the URL, Vercel and Supabase projects, repo, `package.json` name, database and migration names, storage keys (`gb-...`, `groomers-bay-...`), the realtime channel name.
- The header shows only the Ottobay logo (the site name was later removed).
- No em dashes in public copy; NZ spelling.
- Edge Function wording goes live only on a redeploy with Karlos's OK. Nothing is deployed in this work.

## Review Focus

- Dark mode main button: dark text on teal, and on hover. Expect it readable (checked by the contrast script).
- Busy lane dot and words are teal; overdue, flags, errors stay red.
- The groomer's current task title at 375px with the wider Outfit. Expect no overflow (e2e screenshot check).
- The browser bar colour in both themes matches `theme-init.js` and `appearance.ts` (unit test and `csp.spec.ts`).
- Home screen icon on Android: maskable art inside the middle 80%.

---

### Task 1: Brand kit files (PR 1)

**Files:**
- Create: `public/brand/ottobay-logo.svg`, `ottobay-logo-reversed.svg`, `ottobay-app-icon.svg`, `ottobay-wheel.svg`
- Replace: `public/brand/icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png`, `apple-touch-icon.png`
- Rewrite: `docs/brand/brand-guide.md`, `docs/brand/tokens.json`

- [ ] Write the four SVGs from the Window line drawing (14-unit stroke, rings r=27 at cy 76, hubs r=8, t stems at 110 and 158, bar `M99 49 H169`, "bay" as paths). Light: ink #0E1B24, teal #0A7C86. Reversed: white, #3DD6D0.
- [ ] Render the PNGs with Playwright from the SVGs: icons on a teal tile, maskable art scaled to 70% so it stays inside the safe 80%, apple-touch 180 with no rounded corners (iOS rounds it).
- [ ] Rewrite `tokens.json` with the spec's colours and fonts; rewrite the brand guide (logo files and rules, colours with the brand and alarm split, type, voice "Works for any yard", product name rule; pitch voice removed).
- [ ] Verify: open the SVGs and PNGs in a preview page and screenshot it; check `tokens.json` parses.
- [ ] Commit `docs: Ottobay brand kit`, push, open PR 1.

### Task 2: App tokens and the brand and alarm split (PR 2)

**Files:** `src/index.css`, every file in the red-use list (23 files), `src/components/CarStatus.tsx`, `src/components/BayMap.tsx`

**Produces:** tokens `brand`, `brand-deep`, `brand-text`, `on-brand`, `alert`; `red`, `red-deep`, `red-text` no longer exist.

- [ ] Replace the `@theme` and dark blocks with the spec's values. Focus ring uses `--color-brand-text`.
- [ ] Brand: main button (`bg-brand text-on-brand hover:bg-brand-deep`), current-tab lines (Header, YardMap, Reports, YardEditor), picked bay (BayList, BayMap stroke), focus outlines, link hover, Busy lane (`lanes.ts`), the Profile switches.
- [ ] Alert: every `text-red-text` message, overdue stripe, high priority and flag chips, needs-groom, Reports alert numbers, the lock warning box, Cancel job, the flagged checkboxes, the new-PIN box on Staff.
- [ ] Verify: `grep -rn "red-text\|bg-red\|border-red\|accent-red\|outline-red\|stroke-red\|color-red" src` returns nothing; `npm run typecheck`, `npm run test`.

### Task 3: Fonts, name, icons and bar colour (PR 2)

**Files:** `index.html`, `public/manifest.webmanifest`, `public/theme-init.js`, `src/lib/appearance.ts` (+test), `public/sw.js`, `src/App.tsx`, `src/components/{Header,ErrorScreen,TodayStrip}.tsx`, `src/lib/{notify,words}.ts`, `src/state.tsx`, `src/data/backend.ts`, `src/pages/{Home,History}.tsx`, `supabase/functions/forgot-pin/logic.ts`, `supabase/functions/_shared/alertRules.ts`, `supabase/functions/send-alerts/index.ts`, their tests and the e2e tests, `README.md`, `CLAUDE.md`, remove `public/brand/groomers-bay-*` and `public/favicon.svg`.

- [ ] Update the tests first to expect "Ottobay" and the bar colours #ffffff / #111d24; run them and see them fail.
- [ ] Change the words, the Google Fonts link, the favicon to `ottobay-wheel.svg`, the manifest name and SVG icon, the header logos, the CSV name `ottobay-history-<date>.csv`, the chart's mono font name.
- [ ] Verify: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm run test:e2e`, and the Edge Function tests (`deno test` in `supabase/functions` if Deno is installed).
- [ ] Screenshots, light and dark, desktop and 375px: Office, My jobs with a current task, Map, sign-in.
- [ ] Commit, push, open PR 2 based on `main` (it contains PR 1's commit; note it in the description).
