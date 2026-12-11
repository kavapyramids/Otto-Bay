import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 17 (M19): the drawn yard map is one tab stop with arrow keys. Phones get the list, so these run on the desktop project. */

async function openMap(page: Page) {
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: /^Eyad/ }).click()
  await openTab(page, 'Map')
  const map = page.getByRole('group', { name: /yard map$/ })
  await map.getByRole('button').first().waitFor()
  return map
}

const focusedBay = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-bay'))

test('the map is one tab stop, arrows and Home/End move between bays, Enter opens a car, and one Tab leaves', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones get the list, not the drawn map')
  const map = await openMap(page)
  expect(await map.getByRole('button').count()).toBeGreaterThan(10)
  // Exactly one bay is a tab stop, not about 40.
  await expect(map.locator('[data-bay][tabindex="0"]')).toHaveCount(1)

  // Shift+Tab from the Zoom in button (the next stop after the map) lands on that one bay.
  await page.getByRole('button', { name: 'Zoom in' }).focus()
  await page.keyboard.press('Shift+Tab')
  const first = await focusedBay(page)
  expect(first).toBeTruthy()

  await page.keyboard.press('End')
  const last = await focusedBay(page)
  expect(last).not.toBe(first)
  await page.keyboard.press('Home')
  expect(await focusedBay(page)).toBe(first)
  await page.keyboard.press('ArrowRight')
  const moved = await focusedBay(page)
  expect(moved).not.toBe(first)
  // The tab stop went with the focus.
  await expect(map.locator('[data-bay][tabindex="0"]')).toHaveCount(1)
  await expect(map.locator(`[data-bay="${moved}"]`)).toHaveAttribute('tabindex', '0')

  // The focus ring is drawn: a thick outline on the focused bay.
  const width = await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement!.querySelector('rect')!).strokeWidth))
  expect(width).toBeGreaterThanOrEqual(3)

  // Enter opens the bay under the focus; Escape closes it.
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Closing hands focus back to the bay it was opened from. That happens in the dialog's close event, which can land after the
  // dialog stops counting as open; wait for it, or it pulls focus back to the bay after the Tab below has already left the map.
  await expect(map.locator(`[data-bay="${moved}"]`)).toBeFocused()

  // One Tab leaves the map; it does not walk through the other bays.
  await map.locator(`[data-bay="${moved}"]`).focus()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('svg'))).toBe(false)
})

test('zoomed in, an arrow pans a bay that was off screen into view', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones get the list, not the drawn map')
  const map = await openMap(page)
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 6 && (await zoomIn.isEnabled()); i++) await zoomIn.click()
  await map.locator('[data-bay]').first().focus()
  await page.keyboard.press('End')
  const inside = await page.evaluate(() => {
    const bay = document.activeElement!.getBoundingClientRect()
    const box = document.querySelector('svg[aria-label$="yard map"]')!.getBoundingClientRect()
    return bay.left >= box.left - 1 && bay.right <= box.right + 1 && bay.top >= box.top - 1 && bay.bottom <= box.bottom + 1
  })
  expect(inside).toBe(true)
})
