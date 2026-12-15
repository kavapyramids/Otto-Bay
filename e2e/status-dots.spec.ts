import { expect, test } from '@playwright/test'
import { switchPerson } from './helpers.ts'

/** Phase 33: a person's status is a dot with its word, and a groomer's header shows the word on a phone too. */
for (const width of [390, 320]) {
  test(`at ${width}px the header shows the groomer's status word and nothing overflows sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await page.goto('/')
    await switchPerson(page)
    await page.getByRole('button', { name: /^Eyad/ }).click()
    const account = page.locator('#account-button')
    await expect(account.getByText('Free', { exact: true })).toBeVisible()
    const box = (await account.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    // Still on the logo's row: the status did not push the name button down.
    const logo = (await page.locator('header a[href="/"]').first().boundingBox())!
    expect(box.y).toBeLessThan(logo.y + logo.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    // The longest word, On a break, still fits on the row.
    await account.click()
    await page.getByRole('group', { name: 'Your status' }).getByRole('button', { name: 'On a break' }).click()
    await page.keyboard.press('Escape')
    await expect(account.getByText('On a break', { exact: true })).toBeVisible()
    const after = (await account.boundingBox())!
    expect(after.x + after.width).toBeLessThanOrEqual(width)
    expect(after.y).toBeLessThan(logo.y + logo.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}
