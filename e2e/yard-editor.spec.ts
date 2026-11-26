import { expect, test, type Page } from '@playwright/test'
import { openTab, preferDrawnMap, switchPerson } from './helpers.ts'

/** Phase 6, task 1: Tracy and RJ change a yard's layout. Phase 12: the groomers can too; sales see the maps read-only. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

test('Tracy adds a bay and renames the yard; a bay with a car in it cannot be removed', async ({ page }) => {
  await preferDrawnMap(page)
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openTab(page, 'Map')
  await page.getByRole('link', { name: 'Edit yard layouts' }).click()
  await expect(page.getByRole('heading', { name: 'Yard layouts' })).toBeVisible()
  await expectNoSidewaysScroll(page)

  const preview = page.getByRole('group', { name: 'Preview of Moorhouse' })
  await preview.getByRole('button', { name: /^GBA202, middle row 1, bay 2/ }).click()
  await page.getByRole('button', { name: 'Remove this bay' }).click()
  await expect(page.getByRole('status')).toHaveText('Move GBA202 out of bay M1-2 first.')

  await page.getByLabel('Yard name').fill('Moorhouse display yard')
  await page.getByRole('button', { name: 'Add a bay to Left fence' }).click()
  await expect(page.getByRole('group', { name: 'Preview of Moorhouse display yard' }).getByRole('button', { name: 'Empty, fence, bay 5' })).toBeVisible()
  await page.getByRole('button', { name: 'Save layout' }).click()
  await expect(page.getByRole('status')).toHaveText('Saved. The map is updated for everyone.')

  // The real map shows the new bay and name.
  await page.getByRole('link', { name: 'Back to the map' }).click()
  await expect(page.getByRole('button', { name: 'Moorhouse display yard', exact: true })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Moorhouse display yard yard map' }).getByRole('button', { name: 'Empty, fence, bay 5' })).toBeVisible()
})

test('a layout that breaks the rules cannot be saved', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.goto('/yards/edit?yard=moorhouse')
  const middle = page.getByRole('group', { name: 'Middle rows' })
  await middle.getByLabel('Letter').fill('L')
  await expect(page.getByRole('alert')).toHaveText('The fence (L) is a single line of bays.')
  await expect(page.getByRole('button', { name: 'Save layout' })).toBeDisabled()
  await page.getByRole('button', { name: 'Undo changes' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('sales see the maps read-only and the editor sends them back; Eyad can lay out a yard', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Edit yard layouts' })).toHaveCount(0)
  await page.goto('/yards/edit')
  await expect(page).toHaveURL(/\/office$/)

  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await page.getByRole('link', { name: 'Edit yard layouts' }).click()
  await expect(page.getByRole('heading', { name: 'Yard layouts' })).toBeVisible()
  await expect(page).toHaveURL(/yards\/edit/)
})

test('on a phone, map bays are at least 44px, a big yard scrolls inside its box, and a hint says so', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only')
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')
  // The phone shows the bays as a list; the drawn map is one tap away.
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  const bay = page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: /^GBA202/ })
  await bay.scrollIntoViewIfNeeded()
  const box = await bay.locator('rect').boundingBox()
  expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(43.5)
  await expect(page.getByText('Swipe it sideways')).toBeVisible()
  await expectNoSidewaysScroll(page)

  // A car far to the right (from a search or a card) is scrolled into view inside the box (the Map choice is remembered).
  await page.goto('/yards?yard=moorhouse&car=GBA303')
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: /^GBA303/ })).toBeInViewport()
})
