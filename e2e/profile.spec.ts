import { expect, test, type Page } from '@playwright/test'
import { openAccountMenu, switchPerson } from './helpers.ts'

/** Phase 10: the Profile page (demo store, so no PINs) and the Appearance choice. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function openProfile(page: Page) {
  await openAccountMenu(page)
  await page.getByRole('link', { name: 'Profile' }).click()
  await expect(page.getByRole('heading', { name: 'Profile', level: 1 })).toBeVisible()
}

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)

test('Profile opens from the name menu and shows who you are, alerts and appearance', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openProfile(page)
  await expect(page.getByText('No work email yet. Ask Tracy or RJ.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Alerts', level: 2 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Appearance', level: 2 })).toBeVisible()
  // The demo has no PINs, so no Change PIN section; /pin still lands here.
  await expect(page.getByRole('heading', { name: 'Change PIN' })).toHaveCount(0)
  await page.goto('/pin')
  await expect(page).toHaveURL(/\/profile/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('Match my device follows the device, and an explicit choice beats it, even after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const dark = await background(page)
  await openProfile(page)
  await expect(page.getByRole('radio', { name: 'Match my device' })).toBeChecked()

  // The device switches while Match my device is chosen: the page follows.
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  const light = await background(page)
  expect(light).not.toBe(dark)

  // An explicit Dark beats a light device, and survives a reload.
  await page.getByRole('radio', { name: 'Dark' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
  expect(await background(page)).toBe(dark)

  // Back to Match my device: the (light) device wins again.
  await page.getByRole('radio', { name: 'Match my device' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('Switch person on the Profile page goes back to the picker', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openProfile(page)
  await page.getByRole('button', { name: 'Switch person' }).last().click()
  await expect(page.getByRole('button', { name: /^Tracy/ })).toBeVisible()
})
