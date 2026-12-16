import { expect, test } from '@playwright/test'
import { closePopup, openEditDetails, openTab, switchPerson } from './helpers.ts'

/** Phase 30: the Bay on a car's form is chosen on a small map of the yard (BayField), and the Map then shows the car there. */

test('a car is moved to another bay on the mini map, and the main map shows it in the new bay', async ({ page }) => {
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: /^Eyad/ }).click()
  await openTab(page, 'Map')
  const map = page.getByRole('group', { name: 'Moorhouse yard map' })
  await map.getByRole('button', { name: /^GBA202, / }).click()
  const popup = page.getByRole('dialog', { name: /^GBA202/ })
  await openEditDetails(popup)
  await popup.getByRole('button', { name: 'Choose on a map' }).click()

  const picker = page.getByRole('dialog', { name: 'Choose a bay' })
  const free = picker.getByRole('button', { name: /^Moorhouse, .*, free$/ }).first()
  const where = ((await free.getAttribute('aria-label')) ?? '').replace(/^Moorhouse, /, '').replace(/, free$/, '')
  await free.click()
  // The picker closes, the choice shows in the form, and nothing is saved yet.
  await expect(picker).toHaveCount(0)
  await expect(popup.locator('[data-bay-words]')).toHaveText(`Moorhouse, ${where}`)
  await popup.getByRole('button', { name: 'Save', exact: true }).click()
  await closePopup(page)

  await expect(map.getByRole('button', { name: new RegExp(`^GBA202, .*, ${where}, `) })).toBeVisible()
})

test('on a phone the picker is a full-height sheet: the map takes the room left, the zoom buttons sit below it, and the list and Not in a yard stack', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 640, 'phone width only')
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: /^Eyad/ }).click()
  await openTab(page, 'Map')
  await page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: /^GBA202, / }).click()
  await openEditDetails(page.getByRole('dialog', { name: /^GBA202/ }))
  await page.getByRole('dialog', { name: /^GBA202/ }).getByRole('button', { name: 'Choose on a map' }).click()
  const picker = page.getByRole('dialog', { name: 'Choose a bay' })
  await picker.locator('svg[aria-label$="choose a bay"]').waitFor()

  const view = page.viewportSize()!
  const sheet = (await picker.boundingBox())!
  expect(sheet.height).toBeGreaterThan(view.height * 0.97)
  // Everything fits without the sheet scrolling, and the map is what grew.
  expect(await picker.evaluate((d) => d.scrollHeight <= d.clientHeight + 1)).toBe(true)
  const map = (await picker.locator('[data-map]').boundingBox())!
  expect(map.height).toBeGreaterThan(view.height * 0.4)
  // The zoom buttons are below the drawing, so at the default fit they cover no bay (the map clips its bays to its own box).
  const zoom = (await picker.getByRole('group', { name: 'Zoom the map' }).boundingBox())!
  expect(zoom.y).toBeGreaterThanOrEqual(map.y + map.height)
  // "Choose from a list" and "Not in a yard" are stacked, each full width and at least 44px tall.
  const list = (await picker.getByRole('combobox', { name: 'Choose from a list' }).boundingBox())!
  const none = (await picker.getByRole('button', { name: 'Not in a yard' }).boundingBox())!
  expect(none.y).toBeGreaterThanOrEqual(list.y + list.height)
  expect(Math.abs(none.width - list.width)).toBeLessThan(2)
  expect(list.width).toBeGreaterThan(sheet.width - 40)
  expect(list.height).toBeGreaterThanOrEqual(44)
  expect(none.height).toBeGreaterThanOrEqual(44)
})
