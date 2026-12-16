import { expect, test, type Page } from '@playwright/test'
import { openEditDetails, openTab, switchPerson } from './helpers.ts'

/** Phase 38: one car panel from any page, its mixed Notes and photos list, and Mark as sold (demo mode). */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

/** Opens GBA101's panel from its row (or card) on the Cars page. */
async function openFromCars(page: Page) {
  await openTab(page, 'Cars')
  await page.getByRole('searchbox', { name: 'Search cars' }).fill('GBA101')
  await page.getByText('GBA101').first().click()
  const panel = page.getByRole('dialog', { name: /^GBA101/ })
  await expect(panel).toBeVisible()
  return panel
}

test('a car opens over the Cars page, Edit details starts folded, and closing leaves you on Cars', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  const panel = await openFromCars(page)
  await expect(page).toHaveURL(/\/cars$/)
  await expect(panel.locator('details').filter({ has: panel.getByRole('heading', { name: 'Edit details' }) })).not.toHaveAttribute('open', '')
  await expect(panel.getByRole('link', { name: 'See on Map' })).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(page).toHaveURL(/\/cars$/)
})

test("the panel's Notes and photos list mixes car notes and job notes, each saying where it is from, newest first", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  const panel = await openFromCars(page)
  const notes = panel.getByRole('region', { name: 'Notes and photos', exact: true })
  await notes.getByRole('button', { name: 'Add a note' }).click()
  await notes.getByLabel('Note', { exact: true }).fill('Dent on rear door')
  await notes.getByRole('button', { name: 'Save note' }).click()
  const items = notes.getByRole('listitem')
  await expect(items.first()).toContainText('Car note')
  await expect(items.first()).toContainText('Dent on rear door')
  // The sample Groom job's finish note is below it, from the job.
  await expect(notes.getByRole('listitem').filter({ hasText: 'Tyres shined too.' })).toContainText('From a Groom job')
  const order = await items.allTextContents()
  expect(order.findIndex((t) => t.includes('Dent on rear door'))).toBeLessThan(order.findIndex((t) => t.includes('Tyres shined too.')))
})

test('Mark as sold asks about the final Groom job, then the car shows Sold, needs groom', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  const panel = await openFromCars(page)
  await openEditDetails(panel)
  await panel.getByRole('switch', { name: 'Sold' }).click()
  const ask = page.getByRole('dialog', { name: 'Mark as sold' })
  await expect(ask).toBeVisible()
  // Cancel leaves it unsold.
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toHaveCount(0)
  await expect(panel.getByRole('switch', { name: 'Sold' })).not.toBeChecked()
  await panel.getByRole('switch', { name: 'Sold' }).click()
  await ask.getByRole('button', { name: 'Mark as sold' }).click()
  await expect(ask).toHaveCount(0)
  await expect(panel.getByRole('group', { name: 'Status of GBA101' })).toContainText('Sold, needs groom')
  await expect(panel.getByRole('switch', { name: 'Sold' })).toBeChecked()
})
