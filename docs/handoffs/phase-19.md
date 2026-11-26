# Handoff: Phase 19 (native apps)

**Status: draft.** Written 26 Nov 2026. Refresh at the start of the phase. Loop rules: `loop-phases-12-19.md`.

## Goal
Groomers Bay on the Apple App Store and Google Play.

**Done when:** both stores have approved the app and staff can install it.

## Lead's research (26 Nov 2026)
- **Capacitor** wraps the existing web app. iOS builds need a Mac, so use a cloud Mac (Codemagic or GitHub's Mac runners); Karlos is on Windows.
- **Costs:** Apple US$99 a year, Google US$25 once. An organisation account needs a D-U-N-S number.
- **Google Play personal accounts** need a closed test with 12 testers for 14 days before release.
- **Turnstile** may not load at Capacitor's local origin; check before committing to it.
- **Apple:** unlisted distribution, or Apple Business Manager for one company's staff; App Review needs a reviewer login.
- To ask Karlos at the start: distribution, account type, test phones, the reviewer login, the domain.
