import { expect, test, type Page } from '@playwright/test'
import { openAccountMenu, openProfilePage } from './helpers.ts'

/** Phase 20: the first-time tour. These specs turn auto-start back on (the config switches it off for the rest). */
test.use({ storageState: { cookies: [], origins: [] } })

const dialog = (page: Page) => page.getByRole('dialog', { name: /./ })
const heading = (page: Page, name: string) => dialog(page).getByRole('heading', { name })
const card = (page: Page) => page.getByTestId('tour-card')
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

test('Escape closes it and Show me around again replays it from Settings', async ({ page }) => {
  await signIn(page, 'Rosie')
  await expect(heading(page, 'Send a job')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await openProfilePage(page, 'Settings')
  await page.getByRole('button', { name: 'Show me around again' }).click()
  await expect(heading(page, 'Send a job')).toBeVisible()
  // Walk it to the end: Next on every step, Done on the last.
  for (let i = 0; i < 5; i++) await next(page).click()
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  await expect(dialog(page)).toHaveCount(0)
})

test('every step keeps its card inside the screen, clear of the phone tab bar', async ({ page, isMobile }) => {
  await signIn(page, 'Tracy')
  for (let i = 0; i < 6; i++) {
    await expect(card(page)).toBeVisible()
    const box = (await card(page).boundingBox())!
    const view = page.viewportSize()!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(view.width)
    const bar = await page.getByRole('navigation', { name: 'Dashboards' }).boundingBox()
    const limit = isMobile && bar ? bar.y : view.height
    expect(box.y + box.height).toBeLessThanOrEqual(limit + 1)
    if (isMobile) {
      // The card must not sit on top of the button it points at (the ring is drawn a few pixels wider than the button).
      // Polled, because both the ring and the card slide into place for a moment after each step.
      await expect
        .poll(async () => {
          const c = (await card(page).boundingBox())!
          const r = (await page.getByTestId('tour-ring').boundingBox())!
          return c.y + c.height <= r.y || r.y + r.height <= c.y || c.x + c.width <= r.x || r.x + r.width <= c.x
        })
        .toBe(true)
    }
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
  // The card paints with the theme's surface colour, and in dark mode that is not the light theme's white.
  const surface = await page.evaluate(() => {
    const probe = document.createElement('div')
    probe.style.background = 'var(--color-surface)'
    document.body.append(probe)
    const colour = getComputedStyle(probe).backgroundColor
    probe.remove()
    return colour
  })
  expect(await card(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(surface)
  expect(surface).not.toBe('rgb(255, 255, 255)')
})

test('with reduced motion nothing animates', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page, 'Eyad')
  await expect(card(page)).toBeVisible()
  expect(await card(page).evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none')
})

test('the admin gets no tour and no Show me around button', async ({ page }) => {
  await page.goto('/?admin')
  await page.getByRole('button', { name: /^Karlos/ }).click()
  await expect(page.locator('#account-button')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
  await openAccountMenu(page)
  await page.locator('#account-menu').getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Appearance', level: 2 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show me around again' })).toHaveCount(0)
})
