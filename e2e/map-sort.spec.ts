import { expect, test, type Page } from '@playwright/test'
import { openTab, preferDrawnMap, switchPerson } from './helpers.ts'

/** Phase 31: the list beside the map lists every car, By status (Ready first) or By location, and remembers the choice. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

const sections = (page: Page) => page.getByRole('region', { name: /, \d+ cars?$/ })

test('the Map car list sorts by status or by location, each car once, and remembers the choice per person', async ({ page }) => {
  await preferDrawnMap(page)
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')

  // By status first: Ready leads, and every car is listed once.
  const byStatus = page.getByRole('button', { name: 'By status' })
  await expect(byStatus).toHaveAttribute('aria-pressed', 'true')
  await expect(sections(page).first()).toHaveAccessibleName(/^Ready, /)
  await expect(page.getByRole('region', { name: /^Needs groom, / })).toBeVisible()
  const statusRows = await sections(page).getByRole('link').count()

  // By location: each yard, then Not in a yard, the same cars.
  await page.getByRole('button', { name: 'By location' }).click()
  await expect(page.getByRole('region', { name: /^Moorhouse, / })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Ready, / })).toHaveCount(0)
  expect(await sections(page).getByRole('link').count()).toBe(statusRows)

  // A row still opens its car on the map.
  await page.getByRole('region', { name: /^Moorhouse, / }).getByRole('link').first().click()
  await expect(page).toHaveURL(/\/yards\?yard=moorhouse&car=/)
  await page.keyboard.press('Escape')

  // Remembered after a reload; another person keeps their own (By status).
  await page.reload()
  await expect(page.getByRole('button', { name: 'By location' })).toHaveAttribute('aria-pressed', 'true')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await expect(page.getByRole('button', { name: 'By status' })).toHaveAttribute('aria-pressed', 'true')

  // The key under the map is a plain row now, with no Key fold.
  await expect(page.getByRole('list', { name: 'Map key' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Key' })).toHaveCount(0)
})
