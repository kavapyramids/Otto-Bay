import { expect, test, type Page } from '@playwright/test'
import { lane, openAccountMenu, openTab, pickFor, sendJob, switchPerson } from './helpers.ts'

/** Phase 14: a job booked for a later day lives in the Calendar until yard midnight on its day, then joins the board. */

const YARD = 'Pacific/Auckland'
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: YARD, year: 'numeric', month: '2-digit', day: '2-digit' })
const yardDay = (t: number) => dayFmt.format(new Date(t))

/** The yard date n days after the yard's today (via noon UTC, so no daylight-saving slip). */
function yardDayAhead(n: number): string {
  const d = new Date(`${yardDay(Date.now())}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** An instant a few minutes after yard midnight at the start of `day`. */
function justAfterYardMidnight(day: string): number {
  let t = Date.parse(`${day}T00:00:00Z`) - 14 * 3_600_000
  while (yardDay(t) < day) t += 600_000
  return t + 300_000
}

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
  await form.getByLabel('Rego').fill(rego)
  await form.getByLabel('Priority').selectOption(priority)
  await form.getByLabel('Day (optional)').fill(day)
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(page.getByRole('status').filter({ hasText: /^Booked for/ })).toBeVisible()
}

/** A job card on the board or My jobs (the activity feed names a rego too, but is not a card). */
const cardIn = (page: Page, rego: string) => page.locator('[id^="job-"]').filter({ hasText: rego })

const weekWith = async (page: Page, rego: string) => {
  await openTab(page, 'Calendar')
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible()
  const next = page.getByRole('button', { name: /Next week/ })
  for (let i = 0; i < 3 && (await page.getByText(rego).count()) === 0; i++) {
    await next.click()
    await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible()
  }
  await expect(page.getByText(rego)).toBeVisible()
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
  await weekWith(page, 'GBZ901')
  await expect(page.getByText('GBZ901')).toBeVisible()

  // A groomer sees it in the Calendar but not in My jobs.
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await expect(cardIn(page, 'GBZ901')).toHaveCount(0)
  await weekWith(page, 'GBZ901')
  await expect(page.getByText('GBZ901')).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Edit|Cancel) / })).toHaveCount(0)

  // The office edits it from the Calendar and the day is kept.
  await signInAs(page, 'Rosie')
  await weekWith(page, 'GBZ901')
  await page.getByRole('button', { name: 'Edit Groom car GBZ901' }).click()
  const form = page.getByRole('form', { name: 'Change this job' })
  await expect(form.getByLabel('Day (optional)')).toHaveValue(day)
  await form.getByLabel('Details').fill('Wash only')
  await form.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('GBZ901')).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Booked for')

  // Past yard midnight on its day: on the board, in Up next, and startable.
  await page.clock.fastForward(justAfterYardMidnight(day) - Date.now())
  await openTab(page, 'Office')
  await expect(cardIn(page, 'GBZ901').first()).toBeVisible()
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await expect(page.getByRole('region', { name: 'Now' }).getByText('GBZ901')).toBeVisible()
  await cardIn(page, 'GBZ901').getByRole('button', { name: "I'm on it" }).click()
  await expect(cardIn(page, 'GBZ901').getByRole('button', { name: 'Finish' })).toBeVisible()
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
  await expect(page.getByRole('region', { name: /^Up next/ }).getByText('GBZ904')).toBeVisible()
})

test('a booked job can be cancelled from the Calendar, after being asked', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await book(page, 'GBZ902', yardDayAhead(9))
  await weekWith(page, 'GBZ902')
  await page.getByRole('button', { name: 'Cancel Groom car GBZ902' }).click()
  const ask = page.getByRole('group', { name: 'Are you sure?' })
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Cancel job' }).click()
  await expect(page.getByText('GBZ902')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Cancelled')
})

test('booking a later day for a busy groomer asks nothing, and the groomer going Off keeps that job but not a live one', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Office')
  await sendJob(page, 'GBZ931', 'Any groomer', 'high')
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await page.getByRole('button', { name: "I'm on it" }).click()
  await expect(cardIn(page, 'GBZ931').getByRole('button', { name: 'Finish' })).toBeVisible()

  // Eyad is on a job: a job for him today asks, a job booked for next week does not.
  await signInAs(page, 'Rosie')
  await openTab(page, 'Office')
  await sendJob(page, 'GBZ932', 'Eyad')
  await expect(page.getByText("Eyad is on a job. Add this to Eyad's queue, or sort it yourself?")).toBeVisible()
  await page.getByRole('button', { name: 'Add to queue' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Eyad')

  await page.getByRole('button', { name: 'Send a job' }).first().click()
  const form = page.getByRole('form', { name: 'Send a job' })
  await form.getByLabel('Rego').fill('GBZ933')
  await pickFor(form, 'Eyad')
  await form.getByLabel('Day (optional)').fill(yardDayAhead(7))
  await form.getByRole('button', { name: 'Send to Eyad' }).click()
  await expect(page.getByRole('status').filter({ hasText: /^Booked for/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add to queue' })).toHaveCount(0)

  // Eyad goes Off: his live queued job moves to Any groomer; the booked one stays with him.
  await signInAs(page, 'Eyad')
  await openAccountMenu(page)
  await page.locator('#account-menu').getByRole('button', { name: 'Off', exact: true }).click()
  await signInAs(page, 'Rosie')
  await openTab(page, 'Office')
  await expect(await lane(page, 'Any groomer')).toContainText('GBZ932')
  await weekWith(page, 'GBZ933')
  await expect(page.getByRole('article', { name: 'Groom car GBZ933' })).toContainText('Eyad')
})

test('on a phone the Calendar is a day list and nothing scrolls sideways', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 400, 'phone width only')
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await book(page, 'GBZ903', yardDayAhead(8))
  await noSidewaysScroll(page)
  await page.getByRole('button', { name: 'Send a job' }).first().click()
  await noSidewaysScroll(page)
  await page.keyboard.press('Escape')
  await weekWith(page, 'GBZ903')
  await noSidewaysScroll(page)
  // One column of days, not seven across.
  const days = page.getByRole('list').filter({ has: page.getByRole('heading', { level: 2 }) }).first()
  const boxes = await days.locator('> li').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left))
  expect(new Set(boxes).size).toBe(1)
})
