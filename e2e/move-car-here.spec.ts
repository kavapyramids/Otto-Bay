import { expect, test } from '@playwright/test'
import { openTab, preferDrawnMap, switchPerson } from './helpers.ts'

/** Phase 28: a groomer taps an empty bay, picks "Move a car here", and an existing car lands in that bay. */

test('a groomer moves an existing car into an empty bay from the map', async ({ page }) => {
  await preferDrawnMap(page)
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: /^Eyad/ }).click()
  await openTab(page, 'Map')

  // A bay named here, not "whichever empty bay is first", so a change to the sample data cannot move it.
  await page.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }).click()
  const popup = page.getByRole('dialog')
  await popup.getByRole('button', { name: 'Move a car here' }).click()
  await popup.getByLabel('Find a car by rego').fill('GBA202')
  await popup.getByRole('list', { name: 'Cars on the board' }).getByRole('button', { name: /GBA202/ }).click()
  await expect(popup.getByText(/^Move GBA202 from Moorhouse, middle row 1, bay 2 to /)).toBeVisible()
  await popup.getByRole('button', { name: 'Move car' }).click()

  await expect(page.locator('dialog[open]')).toHaveCount(0)
  // The car is drawn once, in the bay it was moved to, and its old bay is free.
  await expect(page.getByRole('button', { name: /^Empty, middle row 1, bay 2/ })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /^GBA202, / })).toHaveCount(1)
})
