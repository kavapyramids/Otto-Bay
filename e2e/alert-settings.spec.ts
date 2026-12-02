import { expect, test, type Page } from '@playwright/test'
import { openProfilePage, switchPerson } from './helpers.ts'

/** Alert settings (2 Dec 2026): the Phone and Email notifications cards on Settings, in the demo store. */

async function openSettingsAs(page: Page, name: string) {
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await openProfilePage(page, 'Settings')
  await expect(page.getByRole('heading', { name: 'Phone notifications', level: 2 })).toBeVisible()
}

/** Headless Chromium always denies notifications, so stand in for a browser where the person allowed them. */
async function allowNotifications(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Notification', {
      value: Object.assign(class {}, { permission: 'granted', requestPermission: async () => 'granted' }),
    })
  })
}

const phone = (page: Page) => page.getByRole('region', { name: 'Phone notifications' })
const email = (page: Page) => page.getByRole('region', { name: 'Email notifications' })

test('phone switches wait until alerts are on for this device', async ({ page }) => {
  await openSettingsAs(page, 'Eyad')
  await expect(phone(page).getByRole('switch', { name: 'New job for me' })).toBeDisabled()
  await expect(page.getByText('Turn on alerts for this device to choose which ones you get.')).toBeVisible()
  await expect(email(page).getByRole('switch', { name: 'New job for me' })).toBeDisabled()
})

test('a groomer turns off new-job alerts on the phone, and it stays off after a reload', async ({ page }) => {
  await allowNotifications(page)
  await openSettingsAs(page, 'Eyad')
  const newJobs = phone(page).getByRole('switch', { name: 'New job for me' })
  await expect(newJobs).toBeEnabled()
  await expect(newJobs).toBeChecked()
  await expect(phone(page).getByRole('switch', { name: 'A job is flagged' })).toHaveCount(0)
  await newJobs.uncheck()
  await expect(page.getByRole('status').filter({ hasText: 'Phone alerts for new jobs are off.' })).toBeVisible()
  await page.reload()
  await expect(newJobs).not.toBeChecked()
  await expect(phone(page).getByRole('switch', { name: 'Reminder: jobs booked for tomorrow' })).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('a manager sees flagged jobs and reminders, and the switches are big enough to tap', async ({ page }) => {
  await allowNotifications(page)
  await openSettingsAs(page, 'Tracy')
  const flagged = phone(page).getByRole('switch', { name: 'A job is flagged' })
  await flagged.uncheck()
  await expect(page.getByRole('status').filter({ hasText: 'Phone alerts for flagged jobs are off.' })).toBeVisible()
  const row = await flagged.locator('xpath=ancestor::label').boundingBox()
  expect(row!.height).toBeGreaterThanOrEqual(44)
  await expect(email(page).getByRole('switch', { name: 'Reminder: jobs booked for tomorrow' })).toBeDisabled()
  await expect(page.getByText('This needs a work email. Ask RJ to add yours.')).toBeVisible()
})
