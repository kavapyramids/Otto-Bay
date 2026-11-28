# Groomers Bay: Project Notes

Last updated: 20 November 2026

## The problem
- I work as a car groomer at a car dealership in Christchurch. My job is grooming the cars the salespeople sell, and moving cars between the main display yard and the storage yard down the road.
- The salespeople don't talk to each other, so they all send me jobs at once (dropping cars off for work, airport pickups and so on) on top of my grooming.
- Most of those jobs are really theirs to do. I only pick them up when I've got no cars to groom.

## What the app does
**1. Jobs page**
- Salespeople send me job requests through the app instead of calling my phone.
- Everyone can see whether I'm FREE or BUSY.
- If I have an open job I haven't marked finished, nobody can give me a new one. They get two options instead:
  - **Add it to the queue**, or
  - **Sort it out themselves**.
- When I tap "Mark finished", the next job in the queue comes through to me automatically.
- Job types: Groom car, Move car to main yard, Move car to storage yard, Drop car off for work, Airport pickup, Other.

**2. Storage Yard page**
- A map of the yard down the road, made of rows and slots, with the gate at the bottom of the screen.
- Tapping a car shows its rego, make/model, colour and exact spot (for example, "Middle row 2, slot 4").
- Only I can add, move, edit or remove cars. Salespeople can view the map but can't change it.

## Demo yard layout (not to scale)
- **Left:** 6 cars along the fence, facing it.
- **Middle:** 3 rows of 4 cars, facing the gate.
- **Right:** 3 rows of 6 cars, facing right.

## The demo
- File: the single-file demo (now `legacy/index.html`). Open it in any browser, on a phone or a laptop.
- Use the "Viewing as" switch at the top to show both the groomer view and a salesperson's view.
- It's only a demo. Data saves on whichever device it's opened on, and it isn't shared between people yet.
- I built it on my own laptop in my own time.

## Building the real version
- **Supabase**: logins and a shared live database, so everyone sees the same jobs and yard. The free tier works for testing; the paid plan is about $25 USD a month.
- **Hosting** on Vercel or Netlify, free to start.
- **Domain name**, optional, about $20 to $40 a year.
- No private server needed.
- Build it so it can serve more than one dealership from the start. Each dealership gets its own account and can draw its own yard layout.

## Turning it into a downloadable app
- Wrap the web app with **Capacitor** to get real iPhone and Android apps. (Rebuilding it in Expo is an alternative, but it's more work.)
- Apple Developer account: about $99 USD a year. Google Play: about $25 USD, one time.
- The iPhone version has to be built on my Mac with Xcode.
- App review takes a few days.
- If it's only for one dealership, use Apple's **custom/unlisted distribution**, because Apple often rejects apps for the public store when only one company can use them. Make it public later if other dealerships come on board.

## Pricing (rough guide only, not financial advice)
- A custom internal app built by a freelancer in NZ often goes for about **$5,000 to $15,000 NZD**. Agencies charge $20,000 and up.
- Or charge a monthly fee of about **$100 to $300 a month** for hosting, support and updates.

## The pitch plan
- Show the bosses the demo. They were happy with it on first look.
- Offer it to the first site as a **trial**. I'm the groomer, so I'm the best person to find problems with it.
- Make it clear that it's my own project and I plan to take it further.
- Once it's polished, develop it and sell it to other dealerships. Every dealership has a groomer.
- Good to do: set a clear end date for the trial, agree what happens after it, and put ownership in writing (even just an email). Ask whether they'd be a reference. Have someone check any agreement if money gets involved.

## Similar apps already out there
- **Porter by Auto AI**: staff scan a hang tag or VIN barcode to find where a car is parked.
- **Solera Lot Management**: big dealer software with a lot map, car statuses, and move tasks sent to porters through a mobile app.
- **My edge:** those are big, mostly American systems. Mine is simple, cheap, built by an actual groomer, and has the one-job-at-a-time lock, which they don't seem to have. It's a strong fit for smaller NZ dealerships.

## Next steps
1. Hear back from the bosses about the trial.
2. Build the real version: Supabase logins and database, plus hosting.
3. Measure the real yard and set up the actual layout.
4. Run the trial at the first site and fix any issues.
5. Later on: the app store version, pricing, and pitching other dealerships.
