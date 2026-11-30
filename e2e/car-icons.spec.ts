import { expect, test, type Page } from '@playwright/test'
import { openTab, preferDrawnMap, switchPerson } from './helpers.ts'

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

test('the Ready list shows the icon with "colour make" in words', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  const ready = page.getByRole('region', { name: /^Ready cars/ })
  const row = ready.getByRole('listitem').filter({ hasText: 'GBA101' })
  await expect(row).toContainText('White Toyota RAV4')
  await expect(row.locator('svg[data-shape="suv"]')).toBeVisible()
})

test('an occupied bay draws its icon once the map is zoomed, clear of the rego, and the bay stays one button', async ({ page }) => {
  await preferDrawnMap(page)
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  const map = page.getByRole('group', { name: 'Moorhouse yard map' })
  await expect(map).toBeVisible()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const bay = map.getByRole('button', { name: /^GBA303, Black ute,/ })
  const icon = bay.locator('svg[data-shape="ute"]')
  await expect(icon).toHaveCount(1)
  await expect(icon).toHaveAttribute('aria-hidden', 'true')
  const a = await icon.boundingBox()
  const t = await bay.locator('text').boundingBox()
  expect(a!.y + a!.height, 'icon sits above the rego').toBeLessThanOrEqual(t!.y + t!.height / 2)
  // Empty bays have none.
  await expect(map.getByRole('button', { name: /^Empty/ }).first().locator('svg')).toHaveCount(0)
})
