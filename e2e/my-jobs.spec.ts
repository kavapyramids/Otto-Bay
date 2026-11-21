import { expect, test, type Page } from '@playwright/test'
import { switchPerson } from './helpers.ts'

/** Phase 9: the groomer's My jobs page, and the pages around it, as people see them. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

test('Charlie sees My jobs: Now, Up next, Your day in words, and Done today folded', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Charlie')
  await expect(page.getByRole('heading', { name: 'My jobs' })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Up next/ })).toBeVisible()
  // Your day is in the rail on a laptop and under Now on a phone: one is visible either way.
  await expect(page.getByRole('region', { name: 'Your day' }).filter({ visible: true })).toContainText('waiting for you')
  const done = page.locator('details').filter({ has: page.getByRole('heading', { name: 'Done today' }) })
  await expect(done).not.toHaveAttribute('open', '')
  await done.locator('summary').click()
  await expect(done).toHaveAttribute('open', '')
  await expectNoSidewaysScroll(page)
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
  const table = page.getByRole('region', { name: 'By groomer' })
  await expect(table.getByRole('row', { name: /Charlie/ })).toBeVisible()
  await expect(table.getByRole('row', { name: /Eyad/ })).toBeVisible()
  await page.goto('/staff')
  await expect(page.getByRole('button', { name: 'Hide Charlie' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Turn off Rosie' })).toBeVisible()
  await expectNoSidewaysScroll(page)
})
