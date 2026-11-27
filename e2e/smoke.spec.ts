import { expect, test } from '@playwright/test'

test('home page lists the staff to sign in as, with the KP Enterprise footer', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: "Who's using Groomers Bay?" })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Eyad/ })).toBeVisible()
  await expect(page.getByRole('contentinfo')).toHaveText('© 2026 KP Enterprise')
})

test('the demo sign-in is unchanged by Forgot PIN: still pick a person, no PIN or reset link', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: "Who's using Groomers Bay?" })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Forgot your PIN?' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Email me a code instead' })).toHaveCount(0)
  await expect(page.getByLabel('Please enter your staff PIN')).toHaveCount(0)
  // The reset page itself only says it isn't in the demo, and never shows a PIN form.
  await page.goto('/reset-pin#not-a-real-token')
  await expect(page.getByText("PIN resets aren't available in the demo.")).toBeVisible()
  await expect(page.getByLabel('New PIN', { exact: true })).toHaveCount(0)
})

test('an address that does not exist goes to the start, with a skip link and a title', async ({ page }) => {
  await page.goto('/no/such/page')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeAttached()
  await expect(page).toHaveTitle('Groomers Bay')
})
