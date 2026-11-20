# 🚗 Groomers Bay

**A job board and storage-yard map for car dealership groomers.**

Groomers Bay stops salespeople from piling jobs onto the groomer all at once. It also shows everyone exactly where each car is parked in the storage yard. It's built by a groomer, for groomers, and is being trialled first at **Miles Toyota, Christchurch, New Zealand**.

> **Current version:** `v0.1.0` (demo). See the [Changelog](CHANGELOG.md).

---

## 📌 About

At most dealerships, the groomer (the vehicle detailer) does more than clean cars. They:

- groom the cars the sales team has sold or is getting ready to sell
- move cars between the **main display yard** and the **storage yard** down the road
- pick up the extra jobs salespeople hand out, like dropping cars off for work or doing airport pickups

### The problem
Salespeople don't coordinate with each other, so several of them hand the groomer jobs at the same time, usually by phone. Jobs stack up on top of the grooming, nobody knows what the groomer is already doing, and time gets lost hunting for cars in the storage yard.

### The solution
Groomers Bay gives the whole team one shared place to:

1. **Send jobs to the groomer.** Requests go through the app instead of the groomer's phone.
2. **See whether the groomer is free or busy.**
3. **Respect a one-job-at-a-time lock.** While the groomer has an unfinished job, nobody can hand them another one. The salesperson can either:
   - **add the job to the queue**, or
   - **sort it out themselves.** Many of these jobs are the salesperson's own responsibility anyway.
4. **Find any car in the storage yard.** A clickable map of rows and slots shows each car's rego, make/model, colour and exact spot.

---

## ✨ Features (v0.1.0 demo)

### 📋 Jobs page
| Feature | Details |
|---|---|
| Status banner | 🟢 **FREE** or 🔴 **BUSY**, with the current job shown |
| Job request form | Job type and details (rego, where, when) |
| Job types | Groom car · Move car to main yard · Move car to storage yard · Drop car off for work · Airport pickup · Other |
| One-job lock | A request sent while the groomer is busy opens a choice: **Add to queue** or **I'll sort it myself** |
| Queue | Waiting jobs, first in, first out |
| Mark finished | Groomer-only. Closes the current job and pulls the next one from the queue automatically |
| Finished today | The last five completed jobs |

### 🗺️ Storage Yard page
| Feature | Details |
|---|---|
| Yard map | Top-down view with the **gate at the bottom** of the screen |
| Demo layout | **Left:** 6 slots along the fence · **Middle:** 3 rows of 4, facing the gate · **Right:** 3 rows of 6, facing right |
| Car details | Tap a car to see its **rego, make/model, colour and location** (e.g. "Middle row 2, slot 4") |
| Groomer-only editing | Only the groomer can add, edit or remove cars. Salespeople can view only |
| Colour-coded cars | Each car is drawn in its own paint colour |

### 👀 Demo mode
A **"Viewing as"** switch in the header flips between the groomer's view and different salespeople's views, so the whole flow can be shown on one device.

> ⚠️ The yard layout in the demo is a stand-in and isn't drawn to the real yard's scale.

---

## 🚀 Running the demo

No install is needed. It's a single self-contained HTML file.

1. Download or clone this repo.
2. Open **`index.html`** in any modern browser (Chrome, Safari, Edge, Firefox) on a phone or computer.

**Limitation:** the demo saves its data in the browser's local storage, so jobs and cars live only on the device you open it on. It isn't shared between people yet. Sharing comes with the real build (see the roadmap).

---

## 📁 Project structure

```
groomers-bay/
├── index.html            # The v0.1.0 demo app (HTML + CSS + JS in one file)
├── README.md             # This file
├── CHANGELOG.md          # Version history
└── docs/
    └── project-notes.md  # Full planning notes, decisions and next steps
```

---

## 🛣️ Roadmap

### ✅ Done so far
- [x] Identified the problem: job overload and no visibility of where cars are
- [x] Designed the two core pages: the Jobs board and the Storage Yard map
- [x] Built a working demo (`v0.1.0`) with the one-job lock, queue and "sort it myself" option
- [x] Built a clickable yard map with groomer-only editing
- [x] Showed the demo to Miles Toyota management
- [x] Researched existing products (see below)

### 🔜 Next: `v0.2.0`, the real web app
- [ ] Logins for the groomer and each salesperson (Supabase Auth)
- [ ] Shared live database, so everyone sees the same jobs and yard (Supabase)
- [ ] Real-time updates when jobs change
- [ ] Map the real storage yard layout
- [ ] Hosting (Vercel or Netlify)

### 🎯 `v1.0.0`, live trial at Miles Toyota
- [ ] Trial with the real sales team
- [ ] Fix issues found during the trial
- [ ] Notifications when a job is assigned or finished

### 🌏 Later
- [ ] Multi-dealership support: each dealership gets its own account and can draw its own yard layout
- [ ] iPhone and Android apps, wrapped with Capacitor
- [ ] Job history and reports

---

## 🔍 How it compares

There are existing dealership lot-management tools, such as **Porter by Auto AI** (scans hang tags or VINs to locate cars) and **Solera's Lot Management** (lot maps and porter move tasks). They're large systems, mostly from the US, built for big dealer groups.

**What makes Groomers Bay different:**
- It's built by an actual dealership groomer, around the real day-to-day problems.
- It has the **one-job-at-a-time lock**, which protects the groomer's time.
- It's simple, cheap and quick to set up, and suits smaller dealerships, starting in New Zealand.

---

## 🧰 Tech

| Now (v0.1.0) | Planned |
|---|---|
| Plain HTML, CSS and JavaScript in one file | Supabase (auth and Postgres database) |
| Browser `localStorage` | Vercel or Netlify hosting |
| No build step | Capacitor for app-store builds |

---

## 👤 Author

Built by **Eyad**, a vehicle groomer at Miles Toyota, Christchurch. Designed and built on his own laptop in his own time.

© 2026 Eyad. All rights reserved.
