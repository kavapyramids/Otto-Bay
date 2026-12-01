import { expect, test, type Page } from '@playwright/test'
import { openAccountMenu } from './helpers.ts'

/** Phase 20: the first-time tour. These specs turn auto-start back on (the config switches it off for the rest). */
test.use({ storageState: { cookies: [], origins: [] } })

const dialog = (page: Page) => page.getByRole('dialog', { name: /./ })
const heading = (page: Page, name: string) => dialog(page).getByRole('heading', { name })
const next = (page: Page) => dialog(page).getByRole('button', { name: 'Next' })

async function signIn(page: Page, name: string) {
  await page.goto('/')
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

test('starts by itself the first time, then not after a reload', async ({ page }) => {
  await signIn(page, 'Eyad')
  await expect(heading(page, 'My jobs')).toBeVisible()
  await expect(dialog(page).getByText('Step 1 of 6')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await page.reload()
  await expect(page.locator('#account-button')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
})

test('Escape closes it and Show me around replays it from Profile', async ({ page }) => {
  await signIn(page, 'Rosie')
  await expect(heading(page, 'Send a job')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await openAccountMenu(page)
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.getByRole('button', { name: 'Show me around' }).click()
  await expect(heading(page, 'Send a job')).toBeVisible()
  // Walk it to the end: Next on every step, Done on the last.
  for (let i = 0; i < 5; i++) await next(page).click()
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  await expect(dialog(page)).toHaveCount(0)
})

test('every step keeps its card inside the screen, clear of the phone tab bar', async ({ page, isMobile }) => {
  await signIn(page, 'Tracy')
  for (let i = 0; i < 6; i++) {
    const card = dialog(page).getByRole('heading').locator('xpath=..')
    await expect(card).toBeVisible()
    const box = (await card.boundingBox())!
    const view = page.viewportSize()!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(view.width)
    const bar = await page.getByRole('navigation', { name: 'Dashboards' }).boundingBox()
    const limit = isMobile && bar ? bar.y : view.height
    expect(box.y + box.height).toBeLessThanOrEqual(limit + 1)
    if (i < 5) {
      await next(page).click()
      await expect(dialog(page).getByText(`Step ${i + 2} of 6`)).toBeVisible()
    }
  }
})

test('works in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await signIn(page, 'RJ')
  await expect(heading(page, 'Send a job')).toBeVisible()
  const card = dialog(page).getByRole('heading').locator('xpath=..')
  expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(17, 29, 36)')
})

test('with reduced motion nothing animates', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page, 'Eyad')
  const card = dialog(page).getByRole('heading').locator('xpath=..')
  await expect(card).toBeVisible()
  expect(await card.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none')
})

test('the admin gets no tour and no Show me around button', async ({ page }) => {
  await page.goto('/?admin')
  await page.getByRole('button', { name: /^Karlos/ }).click()
  await expect(page.locator('#account-button')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
  await openAccountMenu(page)
  await page.getByRole('link', { name: 'Profile' }).click()
  await expect(page.getByRole('heading', { name: 'Profile', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show me around' })).toHaveCount(0)
})
