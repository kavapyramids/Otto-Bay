# Handoff: Phase 15 (feedback)

**Status: in progress** on branch `phase-15-feedback`, started 28 Nov 2026. Loop rules: `loop-phases-12-19.md`.

## Goal
Anyone signed in sends feedback (a bug, a change, something they dislike or like) from the name menu, and Karlos and Eyad read and answer it.

**Done when:** a staff member sends feedback, Karlos or Eyad replies in the app, and the sender sees the reply.

## Decisions (Karlos, 26 Nov 2026)
- **Feedback** goes in the top-right name menu.
- **Only Karlos and Eyad read it.**
- **Name or anonymous:** the sender's name is shown, or they tick "Keep it anonymous". Anonymous feedback saves nothing about the sender, and the form says: "We can't reply to anonymous feedback, but we'll still read it and fix it."
- **Replies** to named feedback, for example "We've fixed your bug, please let us know." In the app first ("My feedback" on Profile, with Received, Working on it or Fixed, and a dot on the name menu). Email copies once the domain and Resend exist.
- The form and the inbox ship together (moved out of Phase 12 on 26 Nov).

## To settle at the start
- A `feedback` table; a reader flag set only from the database for Karlos (admin, Phase 13) and Eyad; row-level security so a sender sees only their own named feedback.
- A rate limit for anonymous sends that doesn't link the count to the feedback row.
