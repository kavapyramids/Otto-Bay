import { expect, test, type Page } from '@playwright/test'
import { closePopup, switchPerson } from './helpers.ts'

/** Phase 37: the Map page's glance, status buttons, search and location panels (demo mode). */

async function openMap(page: Page, size?: { width: number; height: number }) {
  if (size) await page.setViewportSize(size)
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: /^Rosie/ }).click()
  await page.goto('/yards')
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' })).toBeVisible()
}

const keys = (page: Page) => page.getByRole('group', { name: 'Show cars by status' })
const panel = (page: Page, name: RegExp) => page.getByRole('region', { name })
const top = async (loc: ReturnType<Page['locator']>) => (await loc.boundingBox())!.y
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test('laptop: Yard at a glance sits beside the map, and a panel per yard plus Not in a yard is open, headed with its car count', async ({ page, isMobile }) => {
  test.skip(isMobile, 'laptop only')
  await openMap(page, { width: 1280, height: 800 })
  const glance = panel(page, /^Yard at a glance$/)
  const map = page.locator('[data-map]')
  expect(Math.abs((await glance.boundingBox())!.y - (await map.boundingBox())!.y)).toBeLessThan(4)
  // Map and search fill the glance column's height.
  const search = (await page.getByRole('searchbox', { name: 'Find a car by rego or stock number' }).boundingBox())!
  const g = (await glance.boundingBox())!
  expect(Math.abs(search.y + search.height - (g.y + g.height))).toBeLessThan(6)
  await expect(page.getByRole('heading', { level: 2, name: /^Moorhouse, \d+ cars?$/ })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: /^St David St, \d+ cars?$/ })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: /^Not in a yard, \d+ cars?$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Moorhouse/ }).and(page.locator('[aria-expanded]'))).toHaveCount(0)
  await expect(panel(page, /^Moorhouse, /).getByRole('link', { name: /^GBA101/ })).toBeVisible()
  // Not in a yard is the last panel, level with or below the yards; All cars is the key's last button.
  const buttons = keys(page).getByRole('button')
  await expect(buttons.last()).toHaveAccessibleName(/^All cars, \d+ cars$/)
  await expect(page.getByText('Click a status to show those cars.')).toBeVisible()
  expect(await noSidewaysScroll(page)).toBe(true)
})

test('phone: map, then the status strip with All cars first, then search, then folded panels', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only')
  await openMap(page)
  const buttons = keys(page).getByRole('button')
  await expect(buttons.first()).toHaveAccessibleName(/^All cars, \d+ cars$/)
  await expect(page.getByText('Tap a status to show those cars.')).toBeVisible()
  const ys = [await top(page.locator('[data-map]')), await top(keys(page)), await top(page.getByText('Tap a status to show those cars.')), await top(page.getByRole('searchbox', { name: 'Find a car by rego or stock number' })), await top(page.getByRole('button', { name: /^Moorhouse, \d+ free/ }))]
  expect(ys).toEqual([...ys].sort((a, b) => a - b))
  // The strip scrolls inside itself; the page does not scroll sideways.
  expect(await noSidewaysScroll(page)).toBe(true)
  const heading = page.getByRole('button', { name: /^Moorhouse, \d+ free \d+ cars?$/ })
  await expect(heading).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('link', { name: /^GBA101/ })).toHaveCount(0)
  await heading.click()
  await expect(heading).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: /^GBA101/ })).toBeVisible()
  // Edit layout is a pencil alone, still named.
  const edit = page.getByRole('link', { name: 'Edit layout' })
  await expect(edit).toBeVisible()
  await expect(edit.getByText('Edit layout')).toBeHidden()
})

test('iPad portrait: panels are open, the strip wraps with All cars last, and nothing scrolls sideways', async ({ page, isMobile }) => {
  test.skip(isMobile, 'uses its own viewport')
  await openMap(page, { width: 820, height: 1180 })
  await expect(page.getByRole('button', { name: /^Moorhouse, \d+ free/ })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: /^GBA101/ })).toBeVisible()
  await expect(keys(page).getByRole('button').last()).toHaveAccessibleName(/^All cars, /)
  expect(await noSidewaysScroll(page)).toBe(true)
})

test('a status shows only those cars (counts stay), the others fade on the map, and All cars clears it', async ({ page }) => {
  await openMap(page)
  const ready = keys(page).getByRole('button', { name: /^Ready, \d+ cars?$/ })
  const all = keys(page).getByRole('button', { name: /^All cars, / })
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  const before = await keys(page).getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  await ready.click()
  await expect(ready).toHaveAttribute('aria-pressed', 'true')
  await expect(all).toHaveAttribute('aria-pressed', 'false')
  await expect(page).toHaveURL(/\/yards/)
  // GBA101 is Ready and shows; GBA202 (Needs groom) is gone from the panels and faded on the map.
  await expect(page.getByRole('link', { name: /^GBA101/ }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /^GBA202/ })).toHaveCount(0)
  await expect(page.locator('[data-bay][aria-label^="GBA202"]')).toHaveClass(/opacity-25/)
  expect(await keys(page).getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(before)
  await all.click()
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-bay][aria-label^="GBA202"]')).not.toHaveClass(/opacity-25/)
})

test('search by rego or stock number filters the panels and rings the match; a miss is one plain line', async ({ page }) => {
  await openMap(page)
  const box = page.getByRole('searchbox', { name: 'Find a car by rego or stock number' })
  await box.fill('gbb5')
  await expect(page.locator('[data-bay] [data-match]')).toHaveCount(1)
  const hit = page.getByRole('list', { name: 'Matching cars' }).getByRole('link', { name: /^GBB505/ })
  await expect(hit).toBeVisible()
  await hit.click()
  await expect(page).toHaveURL(/\/yards\?yard=moorhouse&car=GBB505$/)
  await expect(box).toHaveValue('')
  await expect(page.getByRole('dialog')).toBeVisible()
  await closePopup(page)
  await box.fill('40217')
  await expect(page.getByRole('list', { name: 'Matching cars' }).getByRole('link', { name: /40217/ })).toBeVisible()
  await box.fill('zz 9')
  await expect(page.getByRole('status').filter({ hasText: 'No car matches' })).toHaveText('No car matches zz 9.')
  expect(await noSidewaysScroll(page)).toBe(true)
})

test('at 375 wide nothing scrolls sideways and the buttons are 44px tall', async ({ page }) => {
  await openMap(page, { width: 375, height: 812 })
  expect(await noSidewaysScroll(page)).toBe(true)
  const targets = [
    ...(await keys(page).getByRole('button').all()),
    page.getByRole('link', { name: 'Edit layout' }),
    page.getByRole('button', { name: /^Moorhouse, \d+ free/ }),
    page.getByRole('searchbox', { name: 'Find a car by rego or stock number' }),
  ]
  for (const t of targets) expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(43.5)
  await page.getByRole('searchbox', { name: 'Find a car by rego or stock number' }).fill('x')
  const clear = (await page.getByRole('button', { name: 'Clear the search' }).boundingBox())!
  expect(clear.width).toBeGreaterThanOrEqual(43.5)
  expect(clear.height).toBeGreaterThanOrEqual(43.5)
})

test('the yard tab row has no vertical overflow, so no stray scroll arrows show beside the tabs', async ({ page }) => {
  await openMap(page)
  const row = page.getByRole('group', { name: 'Pick a yard' })
  await expect(row).toBeVisible()
  expect(await row.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true)
})
