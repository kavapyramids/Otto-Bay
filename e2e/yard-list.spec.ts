import { expect, test } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** The yard map on a phone is a list of bays by section, with a List / Map toggle (Karlos, 22 Nov 2026). */

async function signInAs(page: import('@playwright/test').Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

test('on a phone the Map tab is a list that fits the screen; a tapped car shows its panel; Map draws the map', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only')
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  const list = page.getByRole('group', { name: 'Moorhouse yard bays' })
  await expect(list.getByRole('heading', { name: 'Left fence' })).toBeVisible()
  const fits = await page.evaluate(() => {
    const el = document.querySelector('[aria-label="Moorhouse yard bays"]')!
    return document.documentElement.scrollWidth <= document.documentElement.clientWidth && el.scrollWidth <= el.clientWidth
  })
  expect(fits, 'sideways scroll').toBe(true)

  const row = list.getByRole('button', { name: /GBA202/ })
  await row.scrollIntoViewIfNeeded()
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(43.5)
  await row.click()
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  const panel = page.getByRole('heading', { name: 'Edit or move GBA202' })
  await expect(panel).toBeInViewport()
  await expect(page.locator('div[tabindex="-1"]').filter({ has: panel })).toBeFocused()

  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' })).toBeVisible()
  await expect(list).toHaveCount(0)
})

test('on a phone a link to a car lands on its row', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only')
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await page.goto('/yards?car=GBA303')
  const row = page.getByRole('group', { name: 'Moorhouse yard bays' }).getByRole('button', { name: /GBA303/ })
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toBeInViewport()
  await expect(page.getByText('Toyota Hilux').last()).toBeVisible()
})

test('on a laptop there is no List / Map toggle and the map is drawn', async ({ page, isMobile }) => {
  test.skip(isMobile, 'laptop only')
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Show the yard as' })).toHaveCount(0)
})
