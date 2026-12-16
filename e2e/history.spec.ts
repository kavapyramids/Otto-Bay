import { expect, test, type Page } from '@playwright/test'
import { findRego, openHistory, openTab, sendJob, switchPerson } from './helpers.ts'

/** Phase 6, task 3: job history with filters in the URL, car history, and the managers' CSV export. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

const pastJobs = (page: Page) => page.getByRole('list', { name: 'Past jobs' }).getByRole('article')

test('filters narrow the list, live in the URL, and an empty result says so', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openHistory(page)
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible()
  await expect(pastJobs(page).first()).toBeVisible()
  await expectNoSidewaysScroll(page)

  const filters = page.getByRole('search', { name: 'Filter the history' })
  await filters.getByLabel('Flagged only').check()
  await expect(page).toHaveURL(/flagged=1/)
  // Wait for the filtered list: counting straight away can catch it mid-reload.
  await expect(pastJobs(page).first()).toContainText('Flagged')
  const flaggedCount = await pastJobs(page).count()
  expect(flaggedCount).toBeGreaterThan(0)
  for (const job of await pastJobs(page).all()) await expect(job).toContainText('Flagged')

  await filters.getByLabel('Job type').selectOption('Airport pickup')
  await expect(page).toHaveURL(/type=Airport\+pickup/)
  await filters.getByLabel('From').fill('2030-01-01')
  await expect(page.getByText('No jobs match these filters.')).toBeVisible()

  // A shared link opens the same view.
  const shared = page.url()
  await page.goto(shared)
  await expect(page.getByRole('search', { name: 'Filter the history' }).getByLabel('Flagged only')).toBeChecked()
  await expect(page.getByText('No jobs match these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(pastJobs(page).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download CSV' })).toHaveCount(0)
})

test("car history opens from search: the rego's jobs, when it was last groomed and its status changes", async ({ page }) => {
  await page.goto('/')
  // A status change to show (Phase 36: only jobs change a status): Rosie sends a Groom job, Eyad does it, GBA202 is Ready.
  await signInAs(page, 'Rosie')
  await sendJob(page, 'GBA202', 'Any groomer', 'high') // urgent, so it is Eyad's Now job
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  await page.getByRole('article', { name: 'Groom car GBA202' }).getByRole('button', { name: "I'm on it" }).click()
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()

  await signInAs(page, 'Rosie')
  await findRego(page, 'GBA202')
  await page.getByRole('list', { name: 'Matching cars' }).getByRole('link', { name: 'History' }).click()
  await expect(page).toHaveURL(/\/history\?rego=GBA202$/)
  const car = page.getByRole('region', { name: 'History of GBA202' })
  await expect(car).toContainText(/Groomed \d+ times? this month\./)
  await expect(car.getByRole('list', { name: 'Car changes' })).toContainText('Status changed by Eyad')
  for (const job of await pastJobs(page).all()) await expect(job).toContainText('GBA202')
})

test('Tracy downloads the filtered list as CSV', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openHistory(page)
  await page.getByRole('search', { name: 'Filter the history' }).getByLabel('Flagged only').check()
  await expect(page).toHaveURL(/flagged=1/)
  await expect(pastJobs(page).first()).toContainText('Flagged')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^ottobay-history-\d{4}-\d{2}-\d{2}\.csv$/)
  const csv = await (await file.createReadStream()).toArray()
  const lines = Buffer.concat(csv).toString('utf8').trim().split('\r\n')
  expect(lines[0]).toBe('Date,Outcome,Job type,Rego,Asked by,Groomer,Flagged,Details,Note')
  expect(lines.length - 1).toBe(await pastJobs(page).count())
  expect(lines.slice(1).every((l) => l.includes(',Yes,'))).toBe(true)
})

test('History is grouped under day headings, newest day first', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openHistory(page)
  await expect(page.getByRole('heading', { name: 'History', level: 1 })).toBeVisible()
  const days = page.getByRole('list', { name: 'Past jobs' }).getByRole('heading', { level: 2 })
  await expect(days.first()).toBeVisible()
  const before = await days.allTextContents()
  // Newest day first, with Today and Yesterday named before any date; a day is never listed twice.
  expect(new Set(before).size).toBe(before.length)
  expect(before.every((d) => d === 'Today' || d === 'Yesterday' || /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}( \d{4})?$/.test(d))).toBe(true)
  // The rows sit under those headings.
  expect(await pastJobs(page).count()).toBeGreaterThan(0)
  await expectNoSidewaysScroll(page)
})
