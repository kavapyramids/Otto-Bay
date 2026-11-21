# Phase 9 critique: what a first-time user hits

Written 21 Nov 2026 from screenshots of every page as Rosie (sales), Tracy (manager), RJ (GM) and Charlie (groomer), at 375px and 1280px, in light and dark mode (demo data). Reviews used: `design:design-critique`, `ui-ux-pro-max`, `zizi-skills:information-architecture`, `design:accessibility-review` and `design:ux-copy`. No code was changed.

Most important first in each list. The screen is in brackets.

## What's confusing

1. **Two words for one thing.** The form says "New task", the plan and voice say "job", the board says "Queued" while the groomer sees "Up next", and the office says "In progress" while the groomer sees "Now". A new user can't tell these are the same lists. Pick "job" and one name per stage. (Office, Groomer)
2. **Flagged shows old flags under today's board.** The Flagged column holds flags from Mon 16 and Wed 18 Nov next to "Done today", with no way to clear them, while Reports for Today says "Flagged 0". It reads as two different answers. (Office, Reports)
3. **Who is the person on a card?** On queued cards the person icon means "who asked" (Rosie), and "For Charlie" sits beside it as plain grey text. The groomer the job is for is the more important fact and looks like the less important one. Done cards don't name the groomer at all. (Office)
4. **The nav doesn't change by role.** Charlie (a groomer) sees Office first and Groomer second; sales see a Groomer tab that only says "You're seeing the groomers' screen". Each role should see its own dashboard first. (Header, every page)
5. **The map says different things to different people.** Office: "Tap a car to see where it is." Groomer: "Tap a bay to add, move or remove a car." Fine rules, but the same map with no title or explanation of who can change it. (Office, Groomer)
6. **Two places to add a groomer, two words for removing one.** The Groomers panel on Office has "Add a groomer" and "Hide"; the Staff page has "Add someone" and "Turn off". Same job, different screens and words. (Office, Staff)
7. **The status line is big but thin.** "Eyad: free" in large green type, but it doesn't say what he's on, how many jobs he's done, or how long the oldest job has waited. "3 queued" floats in the corner on its own. (Office)

## What's crowded

1. **The Office page does six jobs at once.** For Tracy at 1280px it runs about 2,400px: status, the whole job form, four board columns, the Groomers panel, Ready cars, and the yard map. On a phone it is about 3,800px and the form comes before the board. (Office)
2. **Every queued card carries five buttons.** High, Medium, Low, Edit and Cancel, all the same weight, on every card. Cancel sits right next to Edit with no difference in look. With three jobs that is fifteen buttons. (Office)
3. **The form takes a whole column all the time.** It sits open on the left with empty space under it, so the board gets squeezed into the right two-thirds even when nobody is sending a job. (Office, laptop)
4. **Empty columns take as much room as full ones.** "In progress (0) Nothing on the go." holds a full column width while Queued stacks three tall cards beside it. (Office, laptop)
5. **History is one long list.** Every past job for the week, each with its own full date line, no grouping by day and no "show more". About 5,700px at 1280px. (History)
6. **The phone header stacks four rows** before any content: logo, "Signed in as", search, then tabs, and Tracy's "Staff" tab wraps onto a fifth line on its own. (Header, phone)

## What's hard to find

1. **The yard map is at the very bottom** of both dashboards, under everything else. "Where is this car?" is a top question and the answer is the last thing on the page. On a phone the map box scrolls sideways and down inside itself, so the right-hand rows are hidden with no hint they're there. (Office, Groomer)
2. **"Send a job" has no button of its own.** The action is a form with a small red "Send to Any groomer" button at its foot. Nothing at the top of the page says "this is where you send a job". (Office)
3. **Ready cars are below the Groomers panel.** It's the list sales care about most and it's three sections down. (Office)
4. **Edit yard layouts is a small underlined link** beside the map, not reachable from the nav. (Office, Tracy and RJ)
5. **Progress numbers live only on Reports**, which sales and groomers can't see, and even Tracy has to leave the board to see today's average wait. (Reports)
6. **"Switch person" and "Change PIN" are small underlined text** in the header corner. (Header)

## What's missing for a first-time user

1. **No "today at a glance".** Nothing on Office shows done vs waiting, average wait and job time, or on-time rate. Reports has the numbers but as six equal boxes and all-red bars, and red is meant for urgent things only in the brand guide. (Office, Reports)
2. **No first-run hints.** Empty states say what is empty ("Nothing on the go.") but not what the section is for or what to do next. The sign-in page doesn't say what Groomers Bay is. (Office, Groomer, Home)
3. **No way to calm the page down.** Sections can't be collapsed, so Tracy can't hide Done today or the Groomers panel once she's seen them. (Office)
4. **No per-groomer view at a glance.** With two groomers there's no side-by-side of who's on what, who has the longer queue, and who's done more today. Reports' By groomer table leaves Charlie out when he has no jobs, instead of showing 0. (Office, Reports)
5. **Tap targets are a bit small on phones.** Buttons are about 40px tall (aim for 44px), and the underlined bay links, "Switch person" and the priority chips are smaller still. Focus rings are the browser default on most buttons; only the home cards and the map have a red one. (Every page, phone)
6. **The groomer's status buttons have no explanation.** "On shift / On break / Off" sits above Now with no word on what it changes (who gets jobs). (Groomer)

## What works (keep it)

- The groomer's Now card: one big job, one big red button. Clear on a phone.
- Rego plates in IBM Plex Mono and written-out countdowns ("Waiting 15 min").
- Status always has a word as well as a colour; dark mode holds up.
- The sign-in page: three clear groups, big name cards.
- No sideways page scroll at 375px.
