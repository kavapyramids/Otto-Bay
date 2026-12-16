import { expect, test, type Page } from '@playwright/test'
import { justAfterYardMidnight, lane, openAccountMenu, openTab, pickFor, pickPriority, sendJob, switchPerson, yardDayAhead } from './helpers.ts'

/** Phase 14: a job booked for a later day lives in the Calendar until yard midnight on its day, then joins the board. Phase 26: the Calendar is a month grid. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function noSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

/** Rosie books an Any groomer job for `day`. */
async function book(page: Page, rego: string, day: string, priority = 'medium') {
  await openTab(page, 'Office')
  await page.getByRole('button', { name: 'Send a job' }).first().click()
  const form = page.getByRole('form', { name: 'Send a job' })
  await form.getByLabel('Car', { exact: true }).fill(rego)
  await pickPriority(form, priority)
  await form.getByLabel('Day', { exact: true }).fill(day)
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(page.getByRole('status').filter({ hasText: /^Booked for/ })).toBeVisible()
}

/** A job card on the board or My jobs (the activity feed names a rego too, but is not a card). */
const cardIn = (page: Page, rego: string) => page.locator('[id^="job-"]').filter({ hasText: rego })

/** Phase 32: a Calendar card is one button that opens the job's pop-up, where Edit and Cancel job are. */
async function openJob(page: Page, rego: string) {
  await page.getByRole('button', { name: new RegExp(`^Groom car ${rego},.*show details$`) }).click()
  const popup = page.getByRole('dialog', { name: 'Groom car' })
  await expect(popup).toBeVisible()
  return popup
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "Thursday 3 December" for 2026-12-03, as the Calendar's day buttons name it. */
const fullDay = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`)
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}
const dayButton = (page: Page, day: string) => page.getByRole('button', { name: new RegExp(`^(Today, )?${fullDay(day)},`) })

/** On a phone the Calendar leads with a strip of seven days (Phase 32): open the month when it is not on show. A laptop always shows it. */
const openMonth = async (page: Page) => {
  const month = page.getByRole('button', { name: 'Month', exact: true })
  if (await month.isVisible()) await month.click()
  await expect(page.getByRole('grid')).toBeVisible()
}

/** Opens the Calendar and taps `day` (from the phone's strip when it is there, else in the month, stepping on when it is not on show), so its jobs are listed. */
const showDay = async (page: Page, rego: string, day: string) => {
  await openTab(page, 'Calendar')
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible()
  if ((await dayButton(page, day).count()) === 0) await openMonth(page)
  const next = page.getByRole('button', { name: /Next month/ })
  for (let i = 0; i < 3 && (await dayButton(page, day).count()) === 0; i++) await next.click()
  await dayButton(page, day).click()
  await expect(page.getByText(rego, { exact: true })).toBeVisible()
}

test('a booked job is in the Calendar, off the board, then lands on its day and can be started', async ({ page }) => {
  await page.clock.install({ time: Date.now() })
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const day = yardDayAhead(8)
  await book(page, 'GBZ901', day, 'high')

  // Not on the Office board (the activity feed names it, a card would not).
  await expect(cardIn(page, 'GBZ901')).toHaveCount(0)

  // In the Calendar.
  await showDay(page, 'GBZ901', day)
  await expect(page.getByText('GBZ901', { exact: true })).toBeVisible()

  // A groomer sees it in the Calendar but not in My jobs.
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await expect(cardIn(page, 'GBZ901')).toHaveCount(0)
  await showDay(page, 'GBZ901', day)
  await expect(page.getByText('GBZ901', { exact: true })).toBeVisible()
  const look = await openJob(page, 'GBZ901')
  await expect(look.getByRole('button', { name: /^(Edit|Cancel job)$/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // The office edits it from the Calendar and the day is kept.
  await signInAs(page, 'Rosie')
  await showDay(page, 'GBZ901', day)
  await (await openJob(page, 'GBZ901')).getByRole('button', { name: 'Edit', exact: true }).click()
  const form = page.getByRole('form', { name: 'Change this job' })
  await expect(form.getByLabel('Day', { exact: true })).toHaveValue(day)
  await form.getByLabel('Details').fill('Wash only')
  await form.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('GBZ901', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Booked for')

  // Past yard midnight on its day: on the board, in Up next, and startable.
  await page.clock.fastForward(justAfterYardMidnight(day) - Date.now())
  await openTab(page, 'Office')
  // On a phone the Any groomer column is folded, and the fold opens by itself only if the job was already live when the page drew.
  await lane(page, 'Any groomer')
  await expect(cardIn(page, 'GBZ901').first()).toBeVisible()
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await expect(page.getByRole('region', { name: 'Now' }).getByText('GBZ901', { exact: true })).toBeVisible()
  await cardIn(page, 'GBZ901').getByRole('button', { name: "I'm on it" }).click()
  await expect(cardIn(page, 'GBZ901').getByRole('button', { name: 'Finish', exact: true })).toBeVisible()
})

test('a job booked at normal priority lands in Up next on its day', async ({ page }) => {
  await page.clock.install({ time: Date.now() })
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const day = yardDayAhead(8)
  await book(page, 'GBZ904', day)
  await page.clock.fastForward(justAfterYardMidnight(day) - Date.now())
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await expect(page.getByRole('region', { name: /^Up next/ }).getByText('GBZ904', { exact: true })).toBeVisible()
})

test('a booked job can be cancelled from the Calendar, after being asked', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const day9 = yardDayAhead(9)
  await book(page, 'GBZ902', day9)
  await showDay(page, 'GBZ902', day9)
  const popup = await openJob(page, 'GBZ902')
  await popup.getByRole('button', { name: 'Cancel job' }).click()
  const ask = popup.getByRole('group', { name: 'Are you sure?' })
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Cancel job' }).click()
  // The pop-up and the card are gone. (Not getByText: the "Cancelled Groom car GBZ902." message names the rego too, so that count depends on timing.)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('article', { name: 'Groom car GBZ902' })).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Cancelled')
})

test('booking a later day for a busy groomer asks nothing, and the groomer going Off keeps that job but not a live one', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Office')
  await sendJob(page, 'GBZ931', 'Any groomer', 'high')
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()
  await expect(cardIn(page, 'GBZ931').getByRole('button', { name: 'Finish', exact: true })).toBeVisible()

  // Eyad is on a job: a job for him today asks, a job booked for next week does not.
  await signInAs(page, 'Rosie')
  await openTab(page, 'Office')
  await sendJob(page, 'GBZ932', 'Eyad')
  await expect(page.getByText("Eyad is on a job. Add this to Eyad's queue, or sort it yourself?")).toBeVisible()
  await page.getByRole('button', { name: 'Add to queue' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Eyad')

  await page.getByRole('button', { name: 'Send a job' }).first().click()
  const form = page.getByRole('form', { name: 'Send a job' })
  await form.getByLabel('Car', { exact: true }).fill('GBZ933')
  await pickFor(form, 'Eyad')
  const day7 = yardDayAhead(7)
  await form.getByLabel('Day', { exact: true }).fill(day7)
  await form.getByRole('button', { name: 'Send to Eyad' }).click()
  await expect(page.getByRole('status').filter({ hasText: /^Booked for/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add to queue' })).toHaveCount(0)

  // Eyad goes Off: his live queued job moves to Any groomer; the booked one stays with him.
  await signInAs(page, 'Eyad')
  await openAccountMenu(page)
  await page.locator('#account-menu').getByRole('button', { name: 'Off shift', exact: true }).click()
  await signInAs(page, 'Rosie')
  await openTab(page, 'Office')
  await expect(await lane(page, 'Any groomer')).toContainText('GBZ932')
  await showDay(page, 'GBZ933', day7)
  await expect(page.getByRole('article', { name: 'Groom car GBZ933' })).toContainText('Eyad')
})

test('on a phone the Calendar leads with a strip of seven days, the month is one tap away, and nothing scrolls sideways', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 400, 'phone width only')
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const soon = yardDayAhead(2)
  const far = yardDayAhead(10)
  await book(page, 'GBZ903', soon)
  await book(page, 'GBZ906', far)
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Send a job' }).first().click()
  await noSidewaysScroll(page)
  await page.keyboard.press('Escape')

  await openTab(page, 'Calendar')
  await expect(page.getByRole('grid')).toHaveCount(0)
  const strip = page.getByRole('group', { name: 'Days' })
  const days = strip.getByRole('button')
  await expect(days).toHaveCount(7)
  // Today first, marked and picked; one row of seven, each at least 44px.
  await expect(days.first()).toHaveAttribute('aria-current', 'date')
  await expect(days.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(days.first()).toHaveAccessibleName(/^Today, /)
  const boxes = await days.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
  expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1)
  for (const b of boxes) {
    expect(b.height).toBeGreaterThanOrEqual(44)
    expect(b.width).toBeGreaterThanOrEqual(44)
  }
  await noSidewaysScroll(page)

  // Tap a day: it is picked and its job is under the strip.
  const soonButton = strip.getByRole('button', { name: `${fullDay(soon)}, 1 booking` })
  await soonButton.click()
  await expect(soonButton).toHaveAttribute('aria-pressed', 'true')
  const stripBox = (await strip.boundingBox())!
  const cardBox = (await page.getByRole('article', { name: 'Groom car GBZ903' }).boundingBox())!
  expect(cardBox.y).toBeGreaterThan(stripBox.y + stripBox.height - 1)

  // Month opens the month grid (42 days in seven columns); picking a day there comes back to the strip on that day.
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  const grid = page.getByRole('grid')
  const cells = await grid.getByRole('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
  expect(cells).toHaveLength(42)
  expect(new Set(cells.map((c) => Math.round(c.left))).size).toBe(7)
  for (const c of cells) expect(c.height).toBeGreaterThanOrEqual(44)
  await noSidewaysScroll(page)
  for (let i = 0; i < 2 && (await dayButton(page, far).count()) === 0; i++) await page.getByRole('button', { name: /Next month/ }).click()
  await dayButton(page, far).click()
  await expect(page.getByRole('grid')).toHaveCount(0)
  const farButton = strip.getByRole('button', { name: `${fullDay(far)}, 1 booking` })
  await expect(farButton).toHaveAttribute('aria-pressed', 'true')
  await expect(farButton).toBeFocused()
  await expect(page.getByText('GBZ906', { exact: true })).toBeVisible()
  // Ten days on is past the rolling seven: the strip is that day's week, and Today goes back.
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(days.first()).toHaveAttribute('aria-current', 'date')
  await expect(page.getByRole('button', { name: 'Today', exact: true })).toHaveCount(0)
  await noSidewaysScroll(page)
})

test('the strip of days keeps every day at least 44px wide at 360px and 320px, scrolling inside its own box, never the page', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 400, 'phone width only')
  await page.goto('/')
  await signInAs(page, 'Rosie')
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 740 })
    await openTab(page, 'Calendar')
    const strip = page.getByRole('group', { name: 'Days' })
    const days = strip.getByRole('button')
    await expect(days).toHaveCount(7)
    const boxes = await days.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
    expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1)
    for (const b of boxes) {
      expect(b.width, `day button at ${width}px`).toBeGreaterThanOrEqual(44)
      expect(b.height).toBeGreaterThanOrEqual(44)
    }
    await noSidewaysScroll(page)
    // The last day, picked, is scrolled into view inside the strip.
    await days.last().click()
    await expect(days.last()).toHaveAttribute('aria-pressed', 'true')
    const inView = await strip.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const picked = el.querySelector('[aria-pressed="true"]')!.getBoundingClientRect()
      return picked.left >= box.left - 1 && picked.right <= box.right + 1
    })
    expect(inView, `picked day in view at ${width}px`).toBe(true)
    await noSidewaysScroll(page)
  }
})

test('on a laptop the day\'s jobs sit in a panel beside the month', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, 'laptop width only')
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const day = yardDayAhead(8)
  await book(page, 'GBZ905', day)
  await showDay(page, 'GBZ905', day)
  const gridBox = (await page.getByRole('grid').boundingBox())!
  const cardBox = (await page.getByRole('article', { name: 'Groom car GBZ905' }).boundingBox())!
  expect(cardBox.x).toBeGreaterThan(gridBox.x + gridBox.width - 1)
  await noSidewaysScroll(page)
})

test('a manager opening the Calendar sees today\'s timeline (hours and the Now line) even with nothing booked: beside the month on a laptop, under it on a phone', async ({ page }) => {
  // 1 pm at the yard, so the Now line is inside 8 am to 5 pm whatever the hour of the run.
  await page.clock.install({ time: new Date('2026-12-03T00:00:00Z') })
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openTab(page, 'Calendar')
  await expect(page.getByText('Nothing booked for this day.')).toBeVisible()
  const hours = page.getByRole('region', { name: 'By the hour' })
  await expect(hours).toBeVisible()
  await expect(hours.getByText(/^Now /)).toBeVisible()
  // 8 am is the first row, at the top of the box, and 5 pm is in it with nothing to scroll (the box grows instead).
  await expect(hours.locator('[data-hour]').first()).toHaveAttribute('data-hour', '8')
  await expect(hours.getByText('8 am', { exact: true })).toBeVisible()
  await expect(hours.getByText('5 pm', { exact: true })).toBeVisible()
  expect(await hours.evaluate((el) => [el.scrollTop, el.scrollHeight <= el.clientHeight])).toEqual([0, true])
  // A phone leads with the strip of days (Phase 32); a laptop with the month.
  const phone = (page.viewportSize()?.width ?? 0) < 640
  const gridBox = (await (phone ? page.getByRole('group', { name: 'Days' }) : page.getByRole('grid')).boundingBox())!
  const hoursBox = (await hours.boundingBox())!
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    expect(hoursBox.x).toBeGreaterThan(gridBox.x + gridBox.width - 1)
    // Phase 31: the day's box is as tall as the month beside it, and the hours fill it evenly down to its bottom.
    const day = (await page.locator('section[aria-labelledby="calendar-day"]').boundingBox())!
    expect(Math.abs(day.y + day.height - (gridBox.y + gridBox.height))).toBeLessThan(2)
    expect(Math.abs(hoursBox.y + hoursBox.height - (day.y + day.height))).toBeLessThan(16)
    const heights = await hours.locator('[data-hour]').evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().height))
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(2)
  } else expect(hoursBox.y).toBeGreaterThan(gridBox.y + gridBox.height - 1)
  await noSidewaysScroll(page)
})

test('a laptop day with many Any time jobs keeps every job and the last hour reachable', async ({ page }) => {
  // Eight bookings in a row through the screen take a while on a busy machine: triple the time, not the checks.
  test.slow()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.clock.install({ time: new Date('2026-12-03T02:00:00Z') })
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const day = '2026-12-10'
  for (let i = 1; i <= 8; i++) await book(page, `GBZ93${i}`, day)
  await showDay(page, 'GBZ931', day)
  const panel = page.locator('section[aria-labelledby="calendar-day"]')
  const reachable = (target: ReturnType<Page['locator']>) =>
    target.evaluate((el) => {
      el.scrollIntoView({ block: 'nearest' })
      const section = el.closest('section')!.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      const inside = r.top >= section.top - 1 && r.bottom <= section.bottom + 1
      // A scroller the person can use (auto or scroll), not one that only script can move (hidden).
      for (let p = el.parentElement; p && p.tagName !== 'SECTION'; p = p.parentElement) {
        if (p.scrollTop > 0 && getComputedStyle(p).overflowY === 'hidden') return false
      }
      return inside
    })
  await expect.poll(() => reachable(panel.getByText('GBZ938', { exact: true }))).toBe(true)
  await expect.poll(() => reachable(panel.locator('[data-hour="17"]'))).toBe(true)
  const hours = page.getByRole('region', { name: 'By the hour' })
  expect((await hours.boundingBox())!.height).toBeGreaterThanOrEqual(150)
  // The scroll-to-first-job sum relies on an hour row measuring from the box itself (the box is positioned).
  expect(await panel.locator('[data-hour="17"]').evaluate((el) => el.parentElement === (el as HTMLElement).offsetParent)).toBe(true)
})

test('the month grid with a fixed clock: heading, tapping a day, next month, the limits, Edit and Cancel', async ({ page }) => {
  // Thursday 3 Dec 2026, 3pm at the yard. The last bookable day is Wednesday 3 Mar 2027.
  await page.clock.install({ time: new Date('2026-12-03T02:00:00Z') })
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await book(page, 'GBZ910', '2026-12-10')
  await book(page, 'GBZ911', '2027-01-05')

  await openTab(page, 'Calendar')
  await expect(page.getByRole('heading', { name: 'December 2026', level: 2 })).toBeVisible()
  await openMonth(page)
  await expect(page.getByRole('heading', { name: 'December 2026', level: 2 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Today, Thursday 3 December, no jobs' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Previous month/ })).toBeDisabled()
  // Days that have passed cannot be tapped.
  await expect(page.getByRole('button', { name: /^Wednesday 2 December/ })).toBeDisabled()

  // Tap a day: its job is listed, the other month's is not.
  await page.getByRole('button', { name: /^Thursday 10 December, 1 job/ }).click()
  await expect(page).toHaveURL(/day=2026-12-10/)
  await expect(page.getByRole('heading', { name: 'Thursday 10 December', level: 2 })).toBeVisible()
  await expect(page.getByText('GBZ910', { exact: true })).toBeVisible()
  await expect(page.getByText('GBZ911', { exact: true })).toHaveCount(0)

  // Next month, then on to the last month: Next is off there. (On a phone, tapping the day went back to the strip.)
  await openMonth(page)
  await page.getByRole('button', { name: /Next month/ }).click()
  await expect(page.getByRole('heading', { name: 'January 2027', level: 2 })).toBeVisible()
  await page.getByRole('button', { name: /Next month/ }).click()
  await page.getByRole('button', { name: /Next month/ }).click()
  await expect(page.getByRole('heading', { name: 'March 2027', level: 2 })).toBeVisible()
  await expect(page.getByRole('button', { name: /Next month/ })).toBeDisabled()
  await expect(page.getByRole('button', { name: /^Thursday 4 March/ })).toBeDisabled()
  await page.getByRole('button', { name: 'This month' }).click()
  await expect(page.getByRole('heading', { name: 'December 2026', level: 2 })).toBeVisible()

  // Keys: arrows move the day, Page down changes month.
  await page.getByRole('button', { name: /^Today, Thursday 3 December/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('heading', { name: 'Thursday 10 December', level: 2 })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Thursday 10 December/ })).toBeFocused()
  await page.keyboard.press('PageDown')
  await expect(page.getByRole('heading', { name: 'January 2027', level: 2 })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Sunday 10 January/ })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { name: 'Tuesday 5 January', level: 2 })).toBeVisible()

  // The whole card opens the pop-up (Enter on it too). Edit keeps the card, with focus back on it; Cancel asks first and the card goes, with focus back on the day.
  const card = page.getByRole('button', { name: /^Groom car GBZ911,.*show details$/ })
  await card.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog', { name: 'Groom car' }).getByRole('button', { name: 'Edit', exact: true }).click()
  const form = page.getByRole('form', { name: 'Change this job' })
  await expect(form.getByLabel('Day', { exact: true })).toHaveValue('2027-01-05')
  await form.getByLabel('Details').fill('Wash only')
  await form.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('GBZ911', { exact: true })).toBeVisible()
  await expect(card).toBeFocused()
  await (await openJob(page, 'GBZ911')).getByRole('button', { name: 'Cancel job' }).click()
  await page.getByRole('group', { name: 'Are you sure?' }).getByRole('button', { name: 'Cancel job' }).click()
  await expect(page.getByRole('article', { name: 'Groom car GBZ911' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Tuesday 5 January, no jobs/ })).toBeFocused()
})
