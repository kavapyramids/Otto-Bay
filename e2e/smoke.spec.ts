import { expect, test } from '@playwright/test'

test('home page loads with both dashboards and the KP Enterprise footer', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Office dashboard' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Groomer dashboard' })).toBeVisible()
  await expect(page.getByRole('contentinfo')).toHaveText('© 2026 KP Enterprise')
})
