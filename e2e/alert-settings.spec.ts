import { expect, test, type Page } from '@playwright/test'
import { openProfilePage, switchPerson } from './helpers.ts'

/** Alert settings (Phase 33): the Alerts grid on Settings, one Email and one Phone switch for each row, in the demo store. */

async function openSettingsAs(page: Page, name: string) {
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await openProfilePage(page, 'Settings')
  await expect(page.getByRole('heading', { name: 'Alerts', level: 2 })).toBeVisible()
}

/** Headless Chromium always denies notifications, so stand in for a browser where the person allowed them. */
async function allowNotifications(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Notification', {
      value: Object.assign(class {}, { permission: 'granted', requestPermission: async () => 'granted' }),
    })
  })
}

const grid = (page: Page) => page.getByRole('table', { name: 'Alerts' })
const rows = (page: Page) => grid(page).getByRole('rowheader')

test('Phone switches wait until alerts are on for this device', async ({ page }) => {
  await openSettingsAs(page, 'Eyad')
  await expect(grid(page).getByRole('switch', { name: 'New job for me, Phone' })).toBeDisabled()
  await expect(page.getByText('Turn on alerts for this device to choose which ones you get.')).toBeVisible()
  await expect(grid(page).getByRole('switch', { name: 'New job for me, Email' })).toBeDisabled()
  await expect(page.getByText(/Phone alerts come from the Ottobay app on your phone, not text messages\./)).toBeVisible()
})

test('a groomer turns off new-job alerts on the phone, and it stays off after a reload', async ({ page }) => {
  await allowNotifications(page)
  await openSettingsAs(page, 'Eyad')
  await expect(rows(page)).toHaveCount(3)
  await expect(rows(page).nth(1)).toContainText('A car I moved')
  const newJobs = grid(page).getByRole('switch', { name: 'New job for me, Phone' })
  await expect(newJobs).toBeEnabled()
  await expect(newJobs).toBeChecked()
  await expect(grid(page).getByRole('switch', { name: 'A car I moved, Phone' })).toBeChecked()
  await expect(grid(page).getByRole('switch', { name: 'A job is flagged, Phone' })).toHaveCount(0)
  await newJobs.uncheck()
  await expect(page.getByRole('status').filter({ hasText: 'New job for me: Phone is off.' })).toBeVisible()
  await page.reload()
  await expect(newJobs).not.toBeChecked()
  await expect(grid(page).getByRole('switch', { name: 'Day-before reminder, Phone' })).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('sales: car moved starts off, and the grid fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await allowNotifications(page)
  await openSettingsAs(page, 'Rosie')
  await expect(grid(page).getByRole('switch', { name: 'A car I moved, Phone' })).not.toBeChecked()
  await expect(grid(page).getByRole('switch', { name: 'Car is ready, Phone' })).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('a manager sees every car moved and flagged jobs, and the switches are big enough to tap', async ({ page }) => {
  await allowNotifications(page)
  await openSettingsAs(page, 'Tracy')
  await expect(rows(page).filter({ hasText: 'A car was moved to a bay' })).toHaveCount(1)
  const flagged = grid(page).getByRole('switch', { name: 'A job is flagged, Phone' })
  await flagged.uncheck()
  await expect(page.getByRole('status').filter({ hasText: 'A job is flagged: Phone is off.' })).toBeVisible()
  const box = await flagged.locator('xpath=ancestor::label').boundingBox()
  expect(box!.height).toBeGreaterThanOrEqual(44)
  await expect(grid(page).getByRole('switch', { name: 'Day-before reminder, Email' })).toBeDisabled()
  await expect(page.getByText('Email needs a work email. Add yours in Profile.')).toBeVisible()
})
