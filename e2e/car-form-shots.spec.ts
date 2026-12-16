import { expect, test, type Locator, type Page } from '@playwright/test'
import { closePopup, openTab, switchPerson } from './helpers.ts'

// Not a check: `PHASE35_SHOTS=docs/handoffs/screens/phase-35 npx playwright test --project=desktop car-form-shots` writes the car form and
// Map pop-up pictures (laptop and phone widths, light and dark, animations off).
const shots = process.env.PHASE35_SHOTS

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Office|My jobs|Map|Groomers' jobs)$/ })).toBeVisible()
}
const map = (page: Page) => page.getByRole('group', { name: 'Moorhouse yard map' })
/** Opens a bay from the keyboard: at phone width the zoom buttons can sit over a bay. */
async function tap(page: Page, bay: RegExp) {
  await map(page).getByRole('button', { name: bay }).first().focus()
  await page.keyboard.press('Enter')
}

async function open(page: Page, who: string, bay: RegExp | 'empty') {
  await page.goto('/')
  await signInAs(page, who)
  await openTab(page, 'Map')
  await tap(page, bay === 'empty' ? /^Empty, / : bay)
}
const dialog = (page: Page) => page.locator('dialog[open]').last()

/** The whole viewport, then the panel scrolled to its end when it is taller than its box. */
async function snap(page: Page, base: string, name: string) {
  await page.screenshot({ path: `${base}-${name}.png` })
  const d = dialog(page)
  const more = await d.evaluate((el) => {
    const before = el.scrollTop
    el.scrollTop = el.scrollHeight
    return el.scrollTop > before
  })
  if (more) await page.screenshot({ path: `${base}-${name}-end.png` })
  await d.evaluate((el) => (el.scrollTop = 0))
}

async function fillAdd(popup: Locator, rego: string) {
  await popup.getByRole('radio', { name: 'Used' }).click()
  await popup.getByLabel('Rego').fill(rego)
  await popup.getByLabel('Make and model').fill('Toyota Yaris')
}

for (const scheme of ['light', 'dark'] as const)
  for (const [size, viewport] of [['laptop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const)
    test(`pictures: ${scheme} ${size}`, async ({ page }, info) => {
      test.skip(!shots || info.project.name !== 'desktop')
      test.setTimeout(120_000)
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.setViewportSize(viewport)
      await page.addInitScript(() => {
        const css = document.createElement('style')
        css.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}'
        document.addEventListener('DOMContentLoaded', () => document.head.append(css))
      })
      const base = `${shots}/${size}-${scheme}`

      // Add a car.
      let popup = await open(page, 'Rosie', 'empty').then(() => dialog(page))
      await snap(page, base, 'add-empty')
      await popup.getByLabel('Rego').fill('ZZ101')
      await popup.getByLabel('Make and model').fill('Toyota Yaris')
      await popup.getByRole('button', { name: 'Add car' }).click()
      await snap(page, base, 'add-error')
      await fillAdd(popup, 'ZZ101')
      await popup.getByRole('combobox', { name: 'Colour' }).fill('b')
      await snap(page, base, 'add-colour-list')
      await popup.getByRole('combobox', { name: 'Colour' }).fill('Teal')
      await popup.getByRole('option', { name: 'Add "Teal"' }).click()
      await snap(page, base, 'add-new-colour')
      await popup.getByRole('button', { name: 'Blue', exact: true }).click()
      await snap(page, base, 'add-new-colour-picked')
      await popup.getByRole('switch', { name: 'Registered' }).uncheck()
      await snap(page, base, 'add-stock')
      await closePopup(page)

      // Edit a car, as sales, as a groomer and registering a stock car.
      await tap(page, /^GBA202, /)
      await snap(page, base, 'edit-sales')
      await page.getByRole('switch', { name: 'Sold' }).check()
      await page.getByRole('switch', { name: 'Unavailable' }).check()
      await snap(page, base, 'edit-sold-unavailable')
      await closePopup(page)
      await tap(page, /^Stock 40217, /)
      await dialog(page).getByRole('switch', { name: 'Registered' }).check()
      await dialog(page).getByLabel('Rego').fill('ZZ404')
      await snap(page, base, 'edit-register-stock')
      await closePopup(page)

      // The pop-up in each state.
      await tap(page, /^GBB404, /)
      await snap(page, base, 'pop-unsold')
      await closePopup(page)
      await tap(page, /^GBA303, /)
      await snap(page, base, 'pop-sold')
      await dialog(page).getByRole('button', { name: 'Picked up' }).click()
      await snap(page, base, 'pop-picked-up-confirm')
      await closePopup(page)
      // GBA525 is in the other yard.
      await page.getByRole('button', { name: 'St David St' }).click()
      await page.getByRole('group', { name: 'St David St yard map' }).getByRole('button', { name: /^GBA525, / }).first().focus()
      await page.keyboard.press('Enter')
      await snap(page, base, 'pop-ready-unavailable')
      await closePopup(page)
      await page.getByRole('button', { name: 'Moorhouse', exact: true }).click()

      // The groomer's view.
      await switchPerson(page)
      await page.getByRole('button', { name: /^Eyad/ }).click()
      await openTab(page, 'Map')
      await tap(page, /^GBA303, /)
      await snap(page, base, 'edit-groomer')
    })
