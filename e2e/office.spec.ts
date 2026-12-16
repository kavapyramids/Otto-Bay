import { expect, test, type Page } from '@playwright/test'
import { findRego, lane, sendJob, switchPerson } from './helpers.ts'

/** Phase 9: the Office page is calm by default, and its Send a job panel is a proper dialog. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

const fold = (page: Page, title: string) => page.locator('details').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
const isOpen = (page: Page, title: string) => fold(page, title).evaluate((el) => (el as HTMLDetailsElement).open)

test("the Office page opens with Done today and Needs a look open and Recent activity closed, and a person's choice is remembered after a reload", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(page.getByRole('heading', { name: 'Office' })).toBeVisible()

  // The right-hand column, top to bottom: Done today, Needs a look (flagged jobs), Recent activity. The board has its own Groomers and Mechanics headings.
  const titles = await page.locator('aside details h2').allTextContents()
  expect(titles.map((t) => t.trim())).toEqual(['Done today', 'Needs a look', 'Recent activity'])
  expect(await isOpen(page, 'Done today')).toBe(true)
  expect(await isOpen(page, 'Needs a look')).toBe(true)
  expect(await isOpen(page, 'Recent activity')).toBe(false)
  await expect(page.getByRole('heading', { level: 2, name: /^(Groomers|Mechanics)$/ })).toHaveText(['Groomers', 'Mechanics'])
  await expect(page.getByRole('heading', { name: 'Flagged', exact: true })).toHaveCount(0)
  // The job chart is a drop-down.
  await expect(page.getByRole('button', { name: 'Show the day chart' })).toHaveAttribute('aria-expanded', 'false')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

  await fold(page, 'Done today').locator('summary').first().click()
  // The choice is saved on the fold's toggle event, a moment after it closes: wait for it, or the reload can beat it.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('gb-folds') ?? '')).toContain('office-done')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Office' })).toBeVisible()
  expect(await isOpen(page, 'Done today')).toBe(false)
  expect(await isOpen(page, 'Needs a look')).toBe(true)

  // Someone else on the same device keeps their own choices.
  await signInAs(page, 'RJ')
  expect(await isOpen(page, 'Done today')).toBe(true)
})

test("Today so far (Phase 32): the ring counts the cards on the board and Done today, and each groomer has a day bar that says the same in words", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(page.getByRole('heading', { name: 'Office' })).toBeVisible()

  const ring = page.getByRole('img', { name: /jobs done today$/ })
  const [, done, total] = /^(\d+) of (\d+) jobs done today$/.exec((await ring.getAttribute('aria-label')) ?? '')!.map(Number)
  // Cards on the board (folded columns on a phone are still on the page) and in Done today.
  const onBoard = await page.getByRole('region', { name: 'Jobs on the board' }).locator('article').count()
  const doneCards = await fold(page, 'Done today').locator('article').count()
  expect(total).toBeGreaterThan(0)
  expect(done).toBe(doneCards)
  expect(total).toBe(onBoard + doneCards)
  await expect(page.getByRole('region', { name: 'Average wait' })).toContainText(/Yesterday( |: none)/)
  await expect(page.getByText(/Typical/)).toHaveCount(0)

  // Eyad's day bar: one segment per job, and the same counts in words under it.
  const eyad = await lane(page, 'Eyad')
  const bar = eyad.getByRole('img', { name: /^Eyad's day: / })
  await expect(bar).toBeVisible()
  const words = ((await bar.getAttribute('aria-label')) ?? '').replace("Eyad's day: ", '')
  await expect(eyad.getByText(words, { exact: true })).toBeVisible()
  const jobs = [...words.matchAll(/(\d+) (done|on the go|waiting)/g)].reduce((n, m) => n + Number(m[1]), 0)
  await expect(bar.locator('> span')).toHaveCount(jobs)

  // The day chart opens from its button.
  await page.getByRole('button', { name: 'Show the day chart' }).click()
  await expect(page.getByRole('img', { name: /^Each job today/ })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('Send a job opens a panel: Escape closes it, focus returns, and the sent message stays', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const button = page.getByRole('button', { name: 'Send a job' })

  await button.click()
  const panel = page.getByRole('dialog', { name: 'Send a job' })
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()

  await button.click()
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()

  await button.click()
  await panel.getByLabel('Car', { exact: true }).fill('GBX300')
  await panel.getByRole('button', { name: /^Send to / }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Sent to')
  await expect(button).toBeFocused()
})

test('Send a job anyway from the search opens the panel while already on Office, and a cancelled one stays shut', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await expect(page.getByRole('heading', { name: 'Office', level: 1 })).toBeVisible()

  await findRego(page, 'zz 9')
  await page.getByRole('link', { name: 'Send a job for ZZ9 anyway' }).click()
  const panel = page.getByRole('dialog', { name: 'Send a job' })
  await expect(panel.getByLabel('Car', { exact: true })).toHaveValue('ZZ9')

  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(page).toHaveURL(/\/office$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Office', level: 1 })).toBeVisible()
  await expect(panel).toHaveCount(0)
})

test('after an action moves a job, keyboard focus goes to the Office heading once Cancel job has taken the card away', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  const title = page.getByRole('heading', { name: 'Office', level: 1 })
  await expect(title).toBeVisible()

  // Cancelling a job takes its card off the board, so focus goes to the page heading.
  const charlie = await lane(page, 'Charlie')
  await sendJob(page, 'GBX500', 'Charlie')
  await expect(page.getByRole('status')).toContainText('Sent to Charlie')
  // Cancel job is in the card's pop-up.
  await charlie.getByRole('article', { name: 'Groom car GBX500' }).getByRole('button', { name: /show details/ }).click()
  const popup = page.getByRole('dialog', { name: 'Groom car' })
  await popup.getByRole('button', { name: 'Cancel job' }).click()
  // It asks first.
  await popup.getByRole('group', { name: 'Are you sure?' }).getByRole('button', { name: 'Cancel job' }).click()
  await expect(popup).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Cancelled Groom car GBX500')
  await expect(title).toBeFocused()
})

test('a waiting card is slim and has no buttons of its own: tapping it opens a pop-up with the details, priority, Edit, Cancel job and Go to yard', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  const charlie = await lane(page, 'Charlie')
  await sendJob(page, 'GBA303', 'Charlie')
  await expect(page.getByRole('status')).toContainText('Sent to Charlie')
  const card = charlie.getByRole('article', { name: 'Groom car GBA303' })

  // The card: title, plate, car, where it is (plain text), the priority chip and the wait. No buttons but the card itself, and no asker.
  await expect(card).toContainText('Moorhouse')
  await expect(card).toContainText('Low')
  await expect(card.getByRole('link')).toHaveCount(0)
  await expect(card.getByRole('button')).toHaveText([/Groom car GBA303/, 'GBA303'])
  await expect(card).not.toContainText('Tracy')

  // Phase 38: the rego plate opens the car's panel over Office, not the job's pop-up. Closing it leaves you on Office with focus on the plate.
  const plate = card.getByRole('button', { name: 'GBA303', exact: true })
  await plate.click()
  const carPanel = page.getByRole('dialog', { name: /^GBA303/ })
  await expect(carPanel).toBeVisible()
  await expect(page).toHaveURL(/\/office$/)
  await expect(page.getByRole('dialog', { name: 'Groom car' })).toHaveCount(0)
  await carPanel.getByRole('button', { name: 'Close' }).click()
  await expect(carPanel).toHaveCount(0)
  await expect(page).toHaveURL(/\/office$/)
  await expect(plate).toBeFocused()

  // Tapping the card opens the pop-up, from the keyboard too.
  const opens = charlie.getByRole('article', { name: 'Groom car GBA303' }).getByRole('button', { name: 'Groom car GBA303, show details' })
  await opens.focus()
  await page.keyboard.press('Enter')
  const popup = page.getByRole('dialog', { name: 'Groom car' })
  await expect(popup).toBeVisible()
  await expect(popup).toContainText('Asked by')
  await expect(popup).toContainText('Tracy')
  await expect(popup.getByRole('button', { name: 'Edit' })).toBeVisible()
  await expect(popup.getByRole('button', { name: 'Cancel job' })).toBeVisible()

  // Priority changes from the pop-up; the card's chip follows.
  await popup.getByRole('group', { name: 'Set priority for Groom car GBA303' }).getByRole('button', { name: 'High' }).click()
  await expect(popup.getByRole('group', { name: 'Set priority for Groom car GBA303' }).getByRole('button', { name: 'High' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(opens).toBeFocused()
  await expect(charlie.getByRole('article', { name: 'Groom car GBA303' })).toContainText('High')

  // Go to yard opens the Map at that car.
  await opens.click()
  await popup.getByRole('link', { name: 'Go to yard' }).click()
  await expect(page).toHaveURL(/\/yards\?car=GBA303/)
})

test('the board has a Groomers group and a Mechanics group, each with its shared queue first, and never widens the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(page.getByRole('heading', { name: 'Office' })).toBeVisible()
  const names = (group: string) => page.getByRole('region', { name: `${group} lanes` }).getByRole('heading', { level: 3 }).allTextContents()
  expect((await names('Groomers'))[0]).toBe('Any groomer')
  expect((await names('Mechanics'))[0]).toBe('Any mechanic')
  expect((await names('Mechanics')).length).toBeGreaterThan(1)
  // A queue has no Free or Busy dot; a person's lane has.
  await expect(page.getByRole('region', { name: 'Any groomer', exact: true }).getByText(/^(Free|Busy)$/)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Any mechanic', exact: true }).getByText(/^(Free|Busy)$/)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Kiz', exact: true }).getByText(/^(Free|Busy)$/)).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('on a phone the lanes stack under the Groomers and Mechanics headings', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(page.getByRole('heading', { level: 2, name: /^(Groomers|Mechanics)$/ })).toHaveText(['Groomers', 'Mechanics'])
  await expect(page.getByRole('heading', { level: 3, name: 'Any mechanic' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test("the demo's sign-in list has a Mechanics group beside Groomers", async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 2, name: 'Mechanics' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Groomers' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Kiz/ })).toBeVisible()
})
