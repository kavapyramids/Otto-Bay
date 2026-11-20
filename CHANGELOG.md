# Changelog

All notable changes to Groomers Bay are recorded in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/):
- **0.x.x**: demo and pre-release builds
- **1.0.0**: first live release at Miles Toyota
- **Patch** (x.x.**1**): bug fixes · **Minor** (x.**1**.x): new features · **Major** (**1**.x.x): big or breaking changes

## [Unreleased]

### Added
- v0.2.0 app foundation: Vite, React, TypeScript, Tailwind CSS 4, React Router 8, date-fns and lucide-react
- Office and Groomer dashboard pages (placeholders until build steps 4 and 5)
- Countdown helper for task cards ("due in 25 min", "8 min overdue"), with unit tests
- GitHub Actions check that runs typecheck, tests and build

### Changed
- The v0.1.0 single-file demo moved to `legacy/index.html`

## [0.1.0] - 2026-11-20
First demo, shown to Miles Toyota management.

### Added
- **Jobs page**
  - FREE / BUSY status banner showing the groomer's current job
  - Job request form with job types: Groom car, Move car to main yard, Move car to storage yard, Drop car off for work, Airport pickup, Other
  - One-job-at-a-time lock: a request sent while the groomer is busy offers **Add to queue** or **I'll sort it myself**
  - First-in, first-out job queue
  - Groomer-only **Mark finished** button, which automatically pulls the next queued job
  - "Finished today" list showing the last five completed jobs
- **Storage Yard page**
  - Top-down yard map with the gate at the bottom
  - Demo layout: 6 slots along the left fence, 3 middle rows of 4 facing the gate, 3 right rows of 6 facing right
  - Tap a car to see its rego, make/model, colour and location
  - Groomer-only add, edit and remove for cars, with colour-coded car tiles
  - Four sample cars for the demo
- **Demo mode:** a "Viewing as" switch for showing both the groomer and salesperson views on one device
- Data is saved in browser local storage, on one device only
- Project documentation: README, CHANGELOG, and planning notes in `docs/project-notes.md`

[Unreleased]: https://github.com/kavapyramids/groomers-bay/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/kavapyramids/groomers-bay/releases/tag/v0.1.0
