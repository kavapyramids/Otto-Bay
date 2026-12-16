import { expect, test, type Page } from '@playwright/test'
import { switchPerson } from './helpers.ts'

/** Phase 32: the rebuilt Reports page on the demo's sample data (a week from the sample migration, plus older demo-only history). */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

test('Tracy sees the week by default, switches to 30 days (remembered), and narrows to one groomer', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await page.goto('/reports')

  const range = page.getByRole('group', { name: 'Date range' })
  await expect(range.getByRole('button', { name: '7 days', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const legend = page.getByRole('list', { name: 'Jobs finished by person' })
  await expect(legend).toContainText('Eyad 39')
  await expect(legend).toContainText('Charlie 3')
  // Every chart has a name and a table behind it.
  await expect(page.getByRole('img', { name: 'Jobs finished each day, by person' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Average job and average wait each day, in minutes' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Jobs started and finished in each hour of the day' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Jobs finished each day, by person' })).toBeAttached()
  await expectNoSidewaysScroll(page)

  await range.getByRole('button', { name: '30 days' }).click()
  await expect(legend).not.toContainText('Eyad 39')
  await page.reload()
  await expect(page.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')

  await range.getByRole('button', { name: 'Today' }).click()
  await expect(legend).toContainText('Eyad 2')
  await expect(page.getByRole('img', { name: 'Jobs finished each hour today, by person' })).toBeVisible()

  await range.getByRole('button', { name: '7 days', exact: true }).click()
  await page.getByRole('combobox', { name: 'Person' }).selectOption({ label: 'Charlie' })
  await expect(legend).toHaveText('Charlie 3')
  const table = page.getByRole('region', { name: 'By person' })
  await expect(table.getByRole('row', { name: /Charlie/ })).toBeVisible()
  await expect(table.getByRole('row', { name: /Eyad/ })).toHaveCount(0)
  await expectNoSidewaysScroll(page)
})

test("a flagged job's rego opens the car's panel over Reports", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.goto('/reports')
  const flags = page.getByRole('list', { name: 'Flagged jobs' })
  await expect(flags).toContainText('Car not where the map says')
  await flags.getByRole('button', { name: 'GBB404' }).click()
  await expect(page.getByRole('dialog', { name: /^GBB404/ })).toBeVisible()
  await expect(page).toHaveURL(/\/reports$/)
})

test('sales staff are sent back to Office', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await page.goto('/reports')
  await expect(page).toHaveURL(/\/office$/)
})

test('Reports lists the mechanics with the groomers, each tagged, and the filter says Everyone', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await page.goto('/reports')
  const table = page.getByRole('region', { name: 'By person' })
  await expect(table.getByRole('row', { name: /Eyad.*Groomer/ })).toBeVisible()
  await expect(table.getByRole('row', { name: /Kiz.*Mechanic/ })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Person' }).locator('option').first()).toHaveText('Everyone')
})
