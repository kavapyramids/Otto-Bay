import { expect, test } from '@playwright/test'

test('home page lists the staff to sign in as, with the KP Enterprise footer', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: "Who's using Groomers Bay?" })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Eyad/ })).toBeVisible()
  await expect(page.getByRole('contentinfo')).toHaveText('© 2026 KP Enterprise')
})
