import { expect, test } from '@playwright/test'

test('home page lists the staff to sign in as, with the KP Enterprise footer', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: "Who's using Ottobay?" })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Eyad/ })).toBeVisible()
  await expect(page.getByRole('contentinfo')).toHaveText('© 2026 KP Enterprise')
})

test('the demo sign-in is still pick a person, with a link to the real sign-in screen and no First time here? link', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: "Who's using Ottobay?" })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Forgot your PIN?' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Email me a code instead' })).toHaveCount(0)
  await expect(page.getByLabel('Please enter your staff PIN')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'First time here?' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sign in with email and password, or a PIN' })).toBeVisible()
  // The reset page itself only says it isn't in the demo, and never shows a PIN form.
  await page.goto('/reset-pin#not-a-real-token')
  await expect(page.getByText("That isn't available in the demo.")).toBeVisible()
  await expect(page.getByLabel('New PIN', { exact: true })).toHaveCount(0)
})

test('an address that does not exist goes to the start, with a skip link and a title', async ({ page }) => {
  await page.goto('/no/such/page')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeAttached()
  await expect(page).toHaveTitle('Ottobay')
})

for (const theme of ['light', 'dark'] as const) {
  test(`the header logo is named, follows the ${theme} theme and downloads no logo file`, async ({ page }) => {
    const files: string[] = []
    page.on('request', (r) => /ottobay-logo/.test(r.url()) && files.push(r.url()))
    await page.addInitScript((t) => localStorage.setItem('gb-appearance', t), theme)
    await page.goto('/')
    await page.getByRole('button', { name: /^Eyad/ }).click()
    const logo = page.locator('header').getByRole('img', { name: 'Ottobay' })
    await expect(logo).toBeVisible()
    // The "otto" letters: white on dark, the ink colour on light.
    const letters = await logo.locator('.logo-ink').evaluate((el) => getComputedStyle(el).stroke)
    expect(letters).toBe(theme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(14, 27, 36)')
    expect(files).toEqual([])
  })
}
