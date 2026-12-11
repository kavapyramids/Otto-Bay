import { expect, test } from '@playwright/test'
import { closePopup, openTab, switchPerson } from './helpers.ts'

/** Phase 30: the Bay on a car's form is chosen on a small map of the yard (BayField), and the Map then shows the car there. */

test('a car is moved to another bay on the mini map, and the main map shows it in the new bay', async ({ page }) => {
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: /^Eyad/ }).click()
  await openTab(page, 'Map')
  const map = page.getByRole('group', { name: 'Moorhouse yard map' })
  await map.getByRole('button', { name: /^GBA202, / }).click()
  const popup = page.getByRole('dialog', { name: /^GBA202/ })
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
