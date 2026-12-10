import { expect, test, type Page } from '@playwright/test'
import { openHistory, openTab, switchPerson } from './helpers.ts'

/** Phase 7, task 2: Tracy and RJ manage staff (demo mode: Phase 27 adds a work email; temporary passwords are in onboarding.spec.ts). */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

test('RJ adds someone, who can then sign in; turning them off takes them off the picker', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.getByRole('link', { name: 'Staff' }).click()
  await expect(page.getByRole('heading', { name: 'Staff', exact: true })).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByLabel('First name').fill('Ana')
  await page.getByLabel('Work email').first().fill('ana@example.com')
  await page.getByLabel('Role').selectOption('sales')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText(/^Ana is added\. Make them a temporary password/)).toBeVisible()
  const row = page.getByRole('listitem').filter({ hasText: 'ana@example.com' })
  await expect(row.getByText('Not set up')).toBeVisible()
  await expect(row.getByRole('button', { name: 'Manage Ana' })).toBeVisible()

  await switchPerson(page)
  await expect(page.getByRole('button', { name: /^Ana/ })).toBeVisible()

  await signInAs(page, 'RJ')
  await page.goto('/staff')
  await page.getByRole('button', { name: 'Manage Ana' }).click()
  await page.getByRole('button', { name: 'Turn off Ana' }).click()
  await page.getByRole('button', { name: 'Turn off', exact: true }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'ana@example.com' }).getByText('Turned off')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Turn Ana back on' })).toBeVisible()

  await switchPerson(page)
  await expect(page.getByRole('button', { name: /^Rosie/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Ana/ })).toHaveCount(0)
})

test('your own sheet has no Turn off, and Escape puts focus back on Manage', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.goto('/staff')
  await page.getByRole('button', { name: 'Manage RJ' }).click()
  const sheet = page.getByRole('dialog', { name: 'RJ' })
  await expect(sheet.getByRole('link', { name: 'Change PIN' })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Turn off RJ' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('button', { name: 'Manage RJ' })).toBeFocused()
})

test('Rosie has no Staff tab, and the page sends her back', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await expect(page.getByRole('link', { name: 'Office' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Staff' })).toHaveCount(0)
  await page.goto('/staff')
  await expect(page).toHaveURL(/\/office$/)
  // Change PIN is only on a manager's own Staff row and on Profile.
  await expect(page.getByRole('link', { name: 'Change PIN' })).toHaveCount(0)
})

test("RJ unlocks Tracy's sign-in after a confirm; History lists it under Sign-in changes", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.getByRole('link', { name: 'Staff' }).click()
  await page.getByRole('button', { name: 'Manage Tracy' }).click()
  await page.getByRole('button', { name: "Unlock Tracy's sign-in" }).click()
  await expect(page.getByText('It changes no password or PIN.')).toBeVisible()
  await page.getByRole('button', { name: 'Unlock sign-in', exact: true }).click()
  await expect(page.getByText("Tracy's wrong tries are cleared.")).toBeVisible()
  await page.getByRole('button', { name: 'Manage RJ' }).click()
  await expect(page.getByRole('button', { name: "Unlock RJ's sign-in" })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await openTab(page, 'Office')
  await openHistory(page)
  await page.locator('details').filter({ has: page.getByRole('heading', { name: 'Sign-in changes, last 7 days' }) }).locator('summary').first().click()
  await expect(page.getByRole('list', { name: 'Sign-in changes' }).getByText("RJ unlocked Tracy's sign-in")).toBeVisible()
})
