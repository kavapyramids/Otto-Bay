import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

// Not a check: `PHASE35_SHOTS=docs/handoffs/screens/phase-35 npx playwright test --project=desktop staff-shots` writes the Staff page and
// side-panel pictures (laptop and phone widths, light, animations off).
const shots = process.env.PHASE35_SHOTS

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}
const dialog = (page: Page) => page.locator('dialog[open]').last()

/** The panel as it opens, then scrolled to its end when it is taller than its box. */
async function snap(page: Page, base: string, name: string) {
  await page.screenshot({ path: `${base}-${name}.png` })
  const more = await dialog(page).evaluate((el) => {
    const before = el.scrollTop
    el.scrollTop = el.scrollHeight
    return el.scrollTop > before
  })
  if (more) await page.screenshot({ path: `${base}-${name}-end.png` })
  await dialog(page).evaluate((el) => (el.scrollTop = 0))
}

for (const [size, viewport] of [['laptop', { width: 1280, height: 900 }], ['phone', { width: 375, height: 812 }]] as const)
  test(`pictures: staff ${size}`, async ({ page }, info) => {
    test.skip(!shots || info.project.name !== 'desktop')
    test.setTimeout(120_000)
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.setViewportSize(viewport)
    await page.addInitScript(() => {
      const css = document.createElement('style')
      css.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'
      document.addEventListener('DOMContentLoaded', () => document.head.append(css))
    })
    const base = `${shots}/staff-${size}-light`
    await page.goto('/')
    await signInAs(page, 'Tracy')
    await openTab(page, 'Staff')
    await expect(page.getByRole('heading', { level: 1, name: 'Staff' })).toBeVisible()
    await page.screenshot({ path: `${base}-a-list.png`, fullPage: true })
    await page.getByRole('button', { name: 'Manage Rosie' }).click()
    await expect(dialog(page)).toBeVisible()
    await snap(page, base, 'b-manage')
    await page.getByRole('button', { name: 'Change Rosie' }).click()
    await snap(page, base, 'c-change-details')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Add a person' }).click()
    await snap(page, base, 'd-add-person')
    await page.keyboard.press('Escape')
    if (size === 'laptop') {
      await openTab(page, 'Office')
      await page.getByRole('button', { name: 'Send a job' }).first().click()
      await expect(dialog(page)).toBeVisible()
      await snap(page, base, 'e-send-a-job')
    }
  })
