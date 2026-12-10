import { expect, test, type Page } from '@playwright/test'
import { openAccountMenu, openProfilePage, switchPerson } from './helpers.ts'

/** Phase 10: the Profile page (demo store, so no PINs) and the Appearance choice. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function openProfile(page: Page) {
  await openProfilePage(page, 'Profile')
  await expect(page.getByRole('heading', { name: 'Profile', level: 1 })).toBeVisible()
}

async function openSettings(page: Page) {
  await openProfilePage(page, 'Settings')
  await expect(page.getByRole('heading', { name: 'Phone notifications', level: 2 })).toBeVisible()
}

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor)

test('Profile opens from the name menu and shows who you are; Settings has phone and email notifications and appearance', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openProfile(page)
  await expect(page.getByText('No work email yet. Ask RJ.')).toBeVisible()
  // A sample person starts with a password and no PIN (Phase 27).
  await expect(page.getByRole('heading', { name: 'Change password' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Set a PIN' })).toBeVisible()
  await openSettings(page)
  await expect(page.getByRole('heading', { name: 'Appearance', level: 2 })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('Tracy adds a work email; that person sees it on Profile and switches the car-ready email on', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openSettings(page)
  const emails = page.getByRole('region', { name: 'Email notifications' }).getByRole('switch', { name: 'Car I asked for is ready' })
  await expect(emails).toBeDisabled()
  await expect(page.getByText('This needs a work email. Ask Tracy or RJ to add yours.')).toBeVisible()

  // Off the Profile page first: it has its own Switch person button as well as the name menu's.
  await page.goto('/office')
  await expect(page.locator('#account-button')).toBeVisible()
  await signInAs(page, 'Tracy')
  await page.goto('/staff')
  await page.getByRole('button', { name: 'Manage Rosie' }).click()
  await page.getByRole('button', { name: 'Change Rosie' }).click()
  await page.getByPlaceholder('Leave blank for none').fill('Rosie@Example.co.nz')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('rosie@example.co.nz')).toBeVisible()

  await signInAs(page, 'Rosie')
  await openProfile(page)
  await expect(page.getByText('rosie@example.co.nz')).toBeVisible()
  await openSettings(page)
  await expect(emails).not.toBeChecked()
  await emails.check()
  await expect(page.getByRole('status').filter({ hasText: 'Car-ready emails are on.' })).toBeVisible()
  await page.reload()
  await expect(emails).toBeChecked()
})

test('Match my device follows the device, and an explicit choice beats it, even after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const dark = await background(page)
  await openSettings(page)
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
  // Sign out sits under the nav (laptop) or the list of pages (phone), both at /profile.
  await openAccountMenu(page)
  await page.locator('#account-menu').getByRole('link', { name: 'Profile' }).click()
  await page.getByRole('main').getByRole('button', { name: 'Switch person' }).click()
  await expect(page.getByRole('button', { name: /^Tracy/ })).toBeVisible()
})
