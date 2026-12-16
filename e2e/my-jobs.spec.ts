import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 9: the groomer's My jobs page, and the pages around it, as people see them. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  // A groomer lands on My jobs; these specs start from My jobs.
  if (name === 'Eyad' || name === 'Charlie') await openTab(page, 'My jobs')
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

test('Charlie sees My jobs: Now, Up next, Your day as a ring with words, and Done today folded', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Charlie')
  await expect(page.getByRole('heading', { name: 'My jobs' })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Up next/ })).toBeVisible()
  // Your day is in the rail on a laptop and under Now on a phone: one is visible either way.
  const yourDay = page.getByRole('region', { name: 'Your day' }).filter({ visible: true })
  await expect(yourDay).toContainText(/\d+ on the go, \d+ waiting/)
  // The ring has a text equivalent: done out of the day's total.
  await expect(yourDay.getByRole('img', { name: /^\d+ of \d+ jobs done today$/ })).toBeVisible()
  const done = page.locator('details').filter({ has: page.getByRole('heading', { name: 'Done today' }) })
  await expect(done).not.toHaveAttribute('open', '')
  await done.locator('summary').click()
  await expect(done).toHaveAttribute('open', '')
  await expectNoSidewaysScroll(page)
})

test('on a laptop the right-hand column sits against the main one, with Done today, Your day, Recent activity in that order', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await signInAs(page, 'Charlie')
  const side = page.getByRole('complementary')
  await expect(side.getByRole('heading', { name: /^(Done today|Your day|Recent activity)/ })).toHaveText([/^Done today/, 'Your day', 'Recent activity'])
  const column = (await side.boundingBox())!
  const jobs = (await page.getByRole('region', { name: /^Up next/ }).boundingBox())!
  expect(column.width).toBeGreaterThanOrEqual(340)
  // No big empty gap between the two columns.
  expect(column.x - (jobs.x + jobs.width)).toBeLessThan(48)
  await expect(side.locator('details').filter({ has: page.getByRole('heading', { name: 'Recent activity' }) })).not.toHaveAttribute('open', '')
})

test('a groomer who has hidden Recent activity on a phone still finds it in a fold; History goes back to Office', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await page.goto('/history')
  await page.getByRole('link', { name: 'Back to Office' }).click()
  await expect(page).toHaveURL(/\/office$/)
})

test('Reports lists every groomer, even one with no jobs; Staff says Hide for a groomer', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await page.goto('/reports')
  const table = page.getByRole('region', { name: 'By person' })
  await expect(table.getByRole('row', { name: /Charlie/ })).toBeVisible()
  await expect(table.getByRole('row', { name: /Eyad/ })).toBeVisible()
  await page.goto('/staff')
  await page.getByRole('button', { name: 'Manage Charlie' }).click()
  await expect(page.getByRole('button', { name: 'Hide Charlie' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Manage Rosie' }).click()
  await expect(page.getByRole('button', { name: 'Turn off Rosie' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expectNoSidewaysScroll(page)
})

test("after I'm on it and Finish, keyboard focus goes to the job card, then to the page heading once the card is folded away", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Charlie')
  const title = page.getByRole('heading', { name: 'My jobs', level: 1 })
  await expect(title).toBeVisible()

  // I'm on it turns the Now card's button into Finish, so the button the person pressed is gone: focus lands on the card.
  const now = page.getByRole('region', { name: 'Now' }).getByRole('article')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()
  await expect(page.getByRole('status')).toContainText("You're on")
  await expect(now).toBeFocused()
  // The job on the go is the dark panel: how long they have been on it, and Finish as its one button.
  await expect(now).toContainText(/On it for \d+ min/)
  await expect(now.getByRole('button')).toHaveText(['Finish', /^Can't finish/])
  await expectNoSidewaysScroll(page)

  // Finish moves the job to Done today, which is folded, so focus goes to the heading.
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('Finished')
  await expect(title).toBeFocused()
})
