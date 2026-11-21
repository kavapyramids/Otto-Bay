import { expect, test, type Page } from '@playwright/test'
import { switchPerson, unfold } from './helpers.ts'

/** Phase 9: the Office page is calm by default, and its Send a job panel is a proper dialog. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

const fold = (page: Page, title: string) => page.locator('details').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
const isOpen = (page: Page, title: string) => fold(page, title).evaluate((el) => (el as HTMLDetailsElement).open)

test('the Office page opens folded, and a person\'s choice is remembered after a reload', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(page.getByRole('heading', { name: 'Office' })).toBeVisible()

  // Done today and Groomers start closed (nothing is flagged today, so Flagged does too); the job chart is a drop-down.
  expect(await isOpen(page, 'Done today')).toBe(false)
  expect(await isOpen(page, 'Groomers')).toBe(false)
  expect(await isOpen(page, 'Flagged')).toBe(false)
  await expect(page.getByRole('button', { name: /Today so far/ })).toHaveAttribute('aria-expanded', 'false')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

  await unfold(page, 'Groomers')
  await expect(page.getByRole('button', { name: 'Hide Eyad' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Office' })).toBeVisible()
  expect(await isOpen(page, 'Groomers')).toBe(true)
  expect(await isOpen(page, 'Done today')).toBe(false)

  // Someone else on the same device keeps their own choices.
  await signInAs(page, 'RJ')
  expect(await isOpen(page, 'Groomers')).toBe(false)
})

test('Send a job opens a panel: Escape closes it, focus returns, and the sent message stays', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  const button = page.getByRole('button', { name: 'Send a job' })

  await button.click()
  const panel = page.getByRole('dialog', { name: 'Send a job' })
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()

  await button.click()
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await expect(button).toBeFocused()

  await button.click()
  await panel.getByLabel('Rego').fill('GBX300')
  await panel.getByRole('button', { name: /^Send to / }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Sent to')
  await expect(button).toBeFocused()
})
