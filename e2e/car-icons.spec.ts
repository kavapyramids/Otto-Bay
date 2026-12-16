import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 18: every car is drawn as a small icon of its body type, in its colour. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

/** The icon beside "colour make" is decorative (the words already say it), so it is found by its shape, not a name. */
const ICON = 'svg[data-shape]'

test('a job card shows the car icon beside its colour and make', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'My jobs')
  const card = page.getByRole('article').filter({ has: page.locator(ICON) }).first()
  await expect(card).toBeVisible()
  await expect(card.locator(ICON).first()).toBeVisible()
  await expect(card.locator(ICON).first()).toHaveAttribute('aria-hidden', 'true')
})

test('a Map panel line names the make and model and the status icon in words', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await page.getByRole('group', { name: 'Show cars by status' }).getByRole('button', { name: /^Ready, / }).click()
  const row = page.getByRole('region', { name: /^Moorhouse, / }).getByRole('listitem').filter({ hasText: 'GBA101' })
  await expect(row).toContainText('Toyota RAV4')
  await expect(row.getByRole('img', { name: 'Ready' })).toBeVisible()
})

test('an occupied bay draws the car from above with its rego on it, and the bay stays one button', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  const map = page.getByRole('group', { name: 'Moorhouse yard map' })
  await expect(map).toBeVisible()
  const bay = map.getByRole('button', { name: /^GBA303, Black ute,/ })
  // The car is drawn at every zoom (no side-view icon any more) and the rego is on the car, so it needs no zoom to read.
  await expect(bay.locator('use[href="#carBody"]')).toHaveCount(1)
  await expect(bay.locator('text')).toHaveText('GBA303')
  await expect(bay.locator('svg[data-shape]')).toHaveCount(0)
  // Empty bays show their number and no car.
  const free = map.getByRole('button', { name: /^Empty/ }).first()
  await expect(free.locator('use')).toHaveCount(0)
  await expect(free.locator('text')).toHaveText(/^\d+$/)
})
