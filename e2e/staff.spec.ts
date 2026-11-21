import { expect, test, type Page } from '@playwright/test'

/** Phase 7, task 2: Tracy and RJ manage staff (demo mode, so no PINs). */

async function signInAs(page: Page, name: string) {
  const switcher = page.getByRole('button', { name: 'Switch person' })
  if (await switcher.isVisible()) await switcher.click()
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

  await page.getByLabel('First name').fill('Ana')
  await page.getByLabel('Role').selectOption('sales')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Ana is added. The demo has no PINs')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('Ana is added.')).toHaveCount(0)

  await page.getByRole('button', { name: 'Switch person' }).click()
  await expect(page.getByRole('button', { name: /^Ana/ })).toBeVisible()

  await signInAs(page, 'RJ')
  await page.goto('/staff')
  await page.getByRole('button', { name: 'Turn off Ana' }).click()
  await page.getByRole('button', { name: 'Turn off', exact: true }).click()
  await expect(page.getByText('Sales · Turned off')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Turn Ana back on' })).toBeVisible()

  await page.getByRole('button', { name: 'Switch person' }).click()
  await expect(page.getByRole('button', { name: /^Rosie/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Ana/ })).toHaveCount(0)
})

test('the rules show their message before anything changes', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'RJ')
  await page.goto('/staff')
  await page.getByRole('button', { name: 'Turn off RJ' }).click()
  await expect(page.getByRole('alert')).toHaveText("You can't turn off your own login.")

  await page.getByLabel('First name').fill('Sam')
  await page.getByLabel('Role').selectOption('groomer')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'one active groomer' })).toHaveText('There can only be one active groomer for now.')
  await expect(page.getByText('Sam', { exact: true })).toHaveCount(0)
})

test('Rosie has no Staff tab, and the page sends her back', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await expect(page.getByRole('link', { name: 'Office' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Staff' })).toHaveCount(0)
  await page.goto('/staff')
  await expect(page).toHaveURL(/\/office$/)
  // The demo has no PINs, so there's no Change PIN either.
  await expect(page.getByRole('link', { name: 'Change PIN' })).toHaveCount(0)
})
