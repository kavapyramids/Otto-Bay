> **DRAFT for review by a New Zealand lawyer. Not legal advice. Not signed or in force.**

# Groomers Bay privacy statement

Last updated: [DATE]

This statement explains how Groomers Bay handles personal information. It is for the people who use Groomers Bay at work and for anyone who opens the app.

## 1. Who we are

1.1 Groomers Bay is a web app that helps car dealership groomers and office staff share jobs and find cars in the storage yard. It runs at https://groomers-bay.vercel.app.

1.2 Groomers Bay is made and run by KP Enterprise, a partnership of Karlos Hennings and [EYAD FULL LEGAL NAME] in Christchurch, New Zealand ("KP", "we", "us"). Our address is [POSTAL ADDRESS].

1.3 Karlos and Eyad own Groomers Bay. Dealerships rent it from us on a subscription.

1.4 Our privacy officer is Karlos Hennings. You can contact him at [PRIVACY OFFICER EMAIL].

## 2. Your workplace is responsible for your information

2.1 If you use Groomers Bay at work, your employer (the dealership) chose to use it and is responsible for your information under the Privacy Act 2020.

2.2 We look after that information for your dealership so we can run Groomers Bay for them. We do not use it for our own purposes. We do not sell it, use it for advertising, or share it with other dealerships.

2.3 Your dealership should have given you a notice before you started using Groomers Bay. If you have questions about how your workplace uses your information, start with your manager.

## 3. Where your information comes from

3.1 Most of it comes from you as you use the app.

3.2 Your managers add your name, role and login when they set you up. They may also add your work email. They can change these later. Colleagues may add jobs for you, or notes that mention you.

## 4. Why we use it

4.1 We use your information only to:

- run the job board and yard map for your dealership;
- sign you in and keep your login safe;
- send you the alerts and emails you have turned on, and the Forgot PIN emails you ask for;
- show managers reports, so they can plan and manage work;
- help you, fix problems and keep Groomers Bay secure.

## 5. What we keep, for how long, and how it's deleted

5.1 Everything below is stored in Sydney, Australia, unless we say otherwise. For full detail, ask for our Retention Schedule.

### Your login

5.2 We keep your first name, your role (groomer, sales, branch manager or general manager), your login name, whether your login is on or off, and whether you are on shift, on a break or off. Everyone signed in at your dealership can see your name and role. These details stay for as long as your login exists. When you leave, a manager turns your login off: you can no longer sign in, but your details stay so the job history still makes sense. Nothing deletes them automatically today, but your dealership can ask us to delete or anonymise them. [BUILD BEFORE PUBLISHING: once built, your details will be deleted, or your name replaced with "Former staff", [12 months] after your login is turned off.]

5.3 We never store your PIN. When you choose one, it is mixed with a secret key and scrambled one way, and only the scrambled result is stored. Nobody can turn that back into your PIN, including us. When you change your PIN, the old result is replaced.

5.4 While you are signed in, your browser holds a sign-in pass. It stops working straight away when you sign out or change your PIN, when you reset it through Forgot PIN, and when a manager resets your PIN or turns your login off. Supabase, which runs sign-in for us, also records your internet address and browser type with each sign-in [check].

5.5 A work email is optional. Only you and your managers can see it, and we use it only for "car is ready" emails (if you turn them on) and for Forgot PIN. It stays until a manager changes or clears it on the Staff page. [BUILD BEFORE PUBLISHING: once built, it will also be removed when your login is turned off.]

### Keeping sign-in safe

5.6 To stop people guessing PINs, we keep short records of sign-in attempts. The internet addresses and work emails in them are scrambled with a secret key, so they cannot be read back, and no PIN is ever kept in them. We keep:

- wrong PIN tries for 1 hour, or 1 day for tries made with a PIN alone;
- the places people sign in from, such as the yard's shared internet, for 30 days after the last sign-in there (removed straight away when that login is turned off);
- Forgot PIN requests for 1 day.

These records are cleared the next time someone signs in or asks for a PIN reset, so they can last a little longer if nobody signs in for a while.

5.7 A Forgot PIN link works once, for 30 minutes, and we store only a scrambled copy of it. It stops working as soon as you use it, ask for a new one, or a manager changes your work email. We remove it a day after it runs out.

### Your work

5.8 For each job we keep the type, the car, the details and finish note anyone types, who asked for it, which groomer it was for, and when it was asked for, started, finished, edited or cancelled.

5.9 We also keep a history of who did what and when. It covers jobs, cars, yard changes, shift changes and staff changes, such as a login being added, turned off or given a new PIN. It never holds a PIN or an email address.

5.10 Managers can see reports showing how many jobs each groomer finished and how long they took on average. The reports are worked out from the jobs and the history, not stored separately. Everyone signed in at your dealership can see the job board and the history, including who did each job.

5.11 For each car we keep the rego, make, colour, where it is parked and its status (for example ready or sold). A groomer can remove a car from the map, but its rego still shows in the job history.

5.12 Groomers can add up to 3 photos to a finished job. Before a photo leaves the phone, the app shrinks it and removes the location and other hidden details. Photos are private: only staff signed in at your dealership can open them, through links that stop working after an hour. The app has no delete button for photos yet.

5.13 **Jobs, the job history, photos and car records are kept until they are deleted. There is no automatic clean-up yet.** Your dealership can ask us to delete records, and we will do it within [30] days. [BUILD BEFORE PUBLISHING: once built, jobs and the job history will be deleted [2 years] after the job is finished, photos [90 days] after the job is finished, and cars [90 days] after they are sold or last changed.]

### Alerts and emails

5.14 If you turn on phone or browser alerts, we keep the alert address your browser gives us, the keys that let us send to it, and a device name such as "iPhone". We keep up to 5 devices for each person. A device is removed when you turn alerts off on it, when you add a sixth device (the oldest goes), or when your phone's alert service tells us the device is gone. Turned-off logins get no alerts. [BUILD BEFORE PUBLISHING: once built, a turned-off login's devices will also be removed.]

5.15 Alert messages are locked so only your device can read them. The alert service cannot read them and drops an undelivered one after an hour. We do not keep a copy.

5.16 "Car is ready" emails (if you turn them on) and Forgot PIN emails go out through Resend. We do not keep a copy. Resend keeps its own record of sent emails for a period it sets [check].

### On your device

5.17 Groomers Bay does not set cookies. To work, it keeps a few small items in your browser on your own device:

| Name | What it does |
|---|---|
| `sb-[PROJECT]-auth-token` | Keeps you signed in. Removed when you sign out. |
| `gb-appearance` | Your choice of light, dark or match my device |
| `gb-folds` | Which sections you have folded away |
| `gb-yard-view` | Whether you last used the map or the list |
| `groomers-bay-push-off` | Remembers that you turned alerts off on this device |

5.18 The demo version also keeps its sample data in your browser (`groomers-bay-demo-v7`, `groomers-bay-demo-v7-emails` and `groomers-bay-person`). That data never leaves your device.

5.19 You can clear these items at any time in your browser's settings. If you clear the first one, you will be signed out.

### Copies kept by our providers

5.20 Our providers keep their own records for a short time, for example logs of visits that include internet addresses. We do not set those periods [check]. If our database provider keeps backups, deleted information stays in a backup until it expires, after at most [BACKUP PERIOD] [check]. We will not restore or use it.

### When your dealership stops using Groomers Bay

5.21 If your dealership asks within [30] days, we give it a copy of its information. We then delete the information from Groomers Bay and from our providers' live systems within [30] days. Backup copies go when the backups expire. We will confirm the deletion in writing if your dealership asks.

## 6. What we don't keep

- We don't keep your PIN, only a one-way scrambled form that cannot be turned back.
- Groomers Bay's own records hold no readable internet addresses. Our sign-in safety records keep them only in scrambled form, for 1 hour to 30 days. (Our providers may still see your address: see section 7.)
- We don't track your location. The app is blocked from asking for it, and it removes location from photos before they are uploaded.
- Groomers Bay has no place for information about the dealership's customers (car buyers). Please don't type customer names or contact details into job details or notes.
- There are no cookies, analytics, advertising or tracking in Groomers Bay, and it is set up so tracking scripts cannot run.
- You sign in with your PIN, not your email. Your work email, if you have one, is used only for the emails described above.
- We send alerts and emails but don't keep copies of them.

## 7. Who we share it with

7.1 We use these providers to run Groomers Bay. Each one handles information to provide its service to us:

| Provider | What it does | Where |
|---|---|---|
| Supabase | Stores the database and photos, and runs sign-in | Sydney, Australia |
| Vercel | Delivers the app to your browser | United States company, worldwide network [check] |
| Cloudflare Turnstile | Robot check when you sign in or ask for a new PIN | United States company, worldwide network [check] |
| Resend | Sends "car is ready" and Forgot PIN emails | United States [check] |
| Google, Apple, Mozilla, Microsoft | Deliver alerts to your phone or browser, depending on which one you use | United States and worldwide [check] |
| Google Fonts | Supplies the app's typefaces | United States and worldwide [check] |

7.2 When you open Groomers Bay, your browser fetches the typefaces from Google Fonts, so Google receives your internet address and browser details. [BUILD BEFORE PUBLISHING: we plan to host the typefaces ourselves. Once that is done, remove this paragraph and the Google Fonts row.]

7.3 The robot check runs in your browser, so Cloudflare receives your internet address and some details about your browser to tell people from bots.

7.4 Your managers and colleagues at your dealership can see the job board, the yard map and the job history, including who did each job.

7.5 We will not share your information with anyone else unless the law requires it, or your dealership asks us to in line with the law.

## 8. Information stored overseas

8.1 Your information is stored in Sydney, Australia. Some providers above are based in the United States or run worldwide networks, so some information (such as your internet address, your work email and alert addresses) may pass through or be handled in other countries.

8.2 Supabase, Vercel and the alert services handle your information for us, not for their own purposes. Cloudflare, Resend and Google may also use some of it, such as your internet address, for their own purposes, for example to stop abuse. [check]

## 9. How we keep it safe

9.1 We take reasonable steps to protect your information, including:

- the database checks every request, so each person sees only what their role allows;
- PINs are never stored, only a scrambled form that cannot be turned back;
- a robot check and limits on wrong PIN tries;
- photos are kept private and open only through links that stop working after an hour;
- all connections are encrypted (HTTPS);
- when you change your PIN or sign out, that session stops working straight away.

9.2 No system is perfectly secure. If a privacy breach is likely to cause serious harm, we will tell your dealership quickly so it can tell you and the Privacy Commissioner.

## 10. Seeing and correcting your information

10.1 You have the right to ask for the personal information held about you, and to ask for it to be corrected (Information Privacy Principles 6 and 7).

10.2 To ask, talk to your manager first. They can see and change most of your details in the app. You can also email our privacy officer at [PRIVACY OFFICER EMAIL]. Because your dealership is responsible for your information, we will pass your request to them and help them answer it.

10.3 We will not charge you for asking.

## 11. Complaints

11.1 If you are unhappy with how your information has been handled, please contact your manager or our privacy officer first, so we can try to put it right.

11.2 You can also complain to the Office of the Privacy Commissioner at https://www.privacy.org.nz.

## 12. Changes to this statement

12.1 We may update this statement when Groomers Bay changes or the law changes. We will post the new version on this page with a new date. If a change is important, we will also tell the dealerships that use Groomers Bay.

---

## Notes for the lawyer

1. **Ownership.** KP Enterprise is a partnership of Karlos Hennings and [EYAD FULL LEGAL NAME] and will stay one. It is not a separate legal person (Partnership Law Act 2019), so the partners are the "we". Please confirm 1.2 and 1.3 read correctly for a partnership.
2. **Agency position.** The statement tells staff their employer is responsible and KP is its agent (section 11). Please confirm section 2 and that KP's privacy officer can properly be the contact for a request KP then passes on.
3. **[BUILD BEFORE PUBLISHING] tags.** Each one marks a deletion rule that is not built yet (see document 14, section 9). Before publishing, either build it and remove the tag, or delete the bracketed sentence. Until a clean-up runs, 5.13 must stay as worded ("kept until they are deleted").
4. **Supabase Auth records (5.4).** Supabase's sign-in service, as standard, records the internet address and browser type with each session and may keep a sign-in audit log [check]. Karlos to confirm on the live project. If confirmed, 5.4 stays; if he turns the audit log off, shorten it.
5. **Scrambled addresses (5.6, section 6).** These are keyed hashes. KP holds the key, so they are still personal information in law, just not readable. "Cannot be read back" is accurate; please confirm it is not misleading.
6. **No cookies.** Groomers Bay itself sets no cookies. The Cloudflare Turnstile widget runs in a frame from Cloudflare and may store its own items there [check]. 5.17 may need "Groomers Bay itself does not set cookies" if so.
7. **Overseas (IPP 12).** 8.2 depends on the providers acting only as agents. Turnstile, Resend and Google Fonts may use some data for their own purposes. See the notes to document 06.
8. **Backups and provider logs (5.20).** The live database is on Supabase's Free plan. [BACKUP PERIOD] must match document 06 clause 11.3(c). Provider log periods are [check].
9. **Deletion on request (5.13).** "Within [30] days" matches document 06 clause 11.2. Today deletion is done by hand by Karlos.
10. **Free text.** Section 6 asks staff not to type customer details. Confirm this, plus the staff notice (document 10), is enough.
11. **Breach promise.** 9.2 promises only to tell the dealership quickly, matching the 24-hour duty in document 06. It does not promise to tell staff directly, since that is the dealership's decision.
12. **Supabase project reference** in the storage name is shown as `[PROJECT]` to avoid publishing the project ID. Confirm this is fine for a public page.
13. **Public visitors.** The only visitors who are not staff are people who open the sign-in page. Vercel, Cloudflare and Google Fonts will see their internet addresses. Confirm this needs no further text.
14. **IPP 3A** (indirect collection, in force 1 May 2026): staff details added by managers come from the employer. Please confirm whether IPP 3A adds anything for the dealership beyond the staff notice (document 10). [check]
15. **One dealership today.** The live service holds one dealership's data. Before a second joins, KP must keep each dealership's data apart (document 14, 4.3), or 2.2 ("not shared with other dealerships") is at risk.
