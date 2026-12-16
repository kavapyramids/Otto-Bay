import { expect, test, type Page } from '@playwright/test'
import { closePopup, openEditDetails, openTab, switchPerson } from './helpers.ts'

/** Phase 35: the car form (Add a car, Edit details) and the car's Map pop-up. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Office|My jobs|Map|Groomers' jobs)$/ })).toBeVisible()
}

const map = (page: Page) => page.getByRole('group', { name: 'Moorhouse yard map' })

/** Opens a car's bay from the keyboard: on a phone the zoom buttons can sit over a bay, so a tap would miss it. */
async function openCar(page: Page, rego: RegExp) {
  await map(page).getByRole('button', { name: rego }).focus()
  await page.keyboard.press('Enter')
}

async function openMap(page: Page, who: string) {
  await page.goto('/')
  await signInAs(page, who)
  await openTab(page, 'Map')
}

/** Taps the first free bay and opens "Add a car" in it. */
async function openAdd(page: Page) {
  await map(page).getByRole('button', { name: /^Empty, / }).first().click()
  const popup = page.getByRole('dialog', { name: /^Add a car, / })
  await expect(popup).toBeVisible()
  return popup
}

async function fillCar(popup: ReturnType<Page['locator']>, make: string, colour: string) {
  await popup.getByLabel('Make and model').fill(make)
  await popup.getByRole('combobox', { name: 'Colour' }).fill(colour)
  await popup.getByRole('option', { name: colour, exact: true }).click()
}

test('Rosie adds a registered car in a free bay', async ({ page }) => {
  await openMap(page, 'Rosie')
  const popup = await openAdd(page)
  await expect(popup.getByRole('radio', { name: 'New' })).toBeFocused()
  await popup.getByLabel('Rego').fill('ZZ101')
  await fillCar(popup, 'Toyota Yaris', 'Blue')
  await popup.getByRole('button', { name: 'Add car' }).click()
  await expect(popup.getByRole('alert')).toHaveText('Pick New or Used.')
  await popup.getByRole('radio', { name: 'Used' }).click()
  await popup.getByLabel('Set status').selectOption('Ready')
  await popup.getByRole('button', { name: 'Add car' }).click()
  await expect(page.getByRole('dialog', { name: /^ZZ101, / })).toBeVisible()
  await closePopup(page)
  await expect(map(page).getByRole('button', { name: /^ZZ101, .*Ready/ })).toBeVisible()
})

test('Rosie adds a stock car, then registers it with its rego', async ({ page }) => {
  await openMap(page, 'Rosie')
  const popup = await openAdd(page)
  await popup.getByRole('radio', { name: 'New' }).click()
  await popup.getByRole('switch', { name: 'Registered' }).uncheck()
  await expect(popup.getByLabel('Rego')).toHaveCount(0)
  await popup.getByLabel('Stock number').fill('60001')
  await fillCar(popup, 'Toyota Hilux', 'Gunmetal')
  await popup.getByRole('button', { name: 'Add car' }).click()
  const car = page.getByRole('dialog', { name: /^Stock 60001, / })
  await expect(car).toBeVisible()
  await openEditDetails(car)
  await car.getByRole('switch', { name: 'Registered' }).check()
  await car.getByLabel('Rego').fill('ZZ202')
  await expect(car.getByLabel('Stock number')).toHaveValue('60001')
  await car.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog', { name: /^ZZ202, / })).toBeVisible()
})

test('a colour that is not in the list is added for everyone, with the closest paint', async ({ page }) => {
  await openMap(page, 'Rosie')
  const popup = await openAdd(page)
  await popup.getByRole('radio', { name: 'Used' }).click()
  await popup.getByLabel('Rego').fill('ZZ303')
  await popup.getByLabel('Make and model').fill('Toyota Corolla')
  await popup.getByRole('combobox', { name: 'Colour' }).fill('Teal')
  await popup.getByRole('option', { name: 'Add "Teal"' }).click()
  await expect(popup.getByText(/Pick the closest paint/)).toBeVisible()
  const addColour = popup.getByRole('button', { name: 'Add colour' })
  await expect(addColour).toBeDisabled()
  await popup.getByRole('button', { name: 'Blue', exact: true }).click()
  await addColour.click()
  await expect(popup.getByRole('combobox', { name: 'Colour' })).toHaveValue('Teal')
  await popup.getByRole('button', { name: 'Add car' }).click()
  await expect(page.getByRole('dialog', { name: /^ZZ303, / })).toBeVisible()
  // Everyone can now pick it.
  await closePopup(page)
  const again = await openAdd(page)
  await again.getByRole('combobox', { name: 'Colour' }).fill('Tea')
  await expect(again.getByRole('option', { name: 'Teal', exact: true })).toBeVisible()
})

test('sales set and clear Sold on a car; a groomer cannot', async ({ page }) => {
  await openMap(page, 'Rosie')
  await openCar(page, /^GBA202, /)
  const popup = page.getByRole('dialog', { name: /^GBA202, / })
  await openEditDetails(popup)
  const sold = popup.getByRole('switch', { name: 'Sold' })
  // Phase 38: Sold asks about the final Groom job first; the car is sold when that is answered.
  await sold.click()
  await page.getByRole('dialog', { name: 'Mark as sold' }).getByRole('button', { name: 'Mark as sold' }).click()
  await expect(page.getByRole('dialog', { name: 'Mark as sold' })).toHaveCount(0)
  await expect(popup.getByText('Sold', { exact: true }).first()).toBeVisible()
  await expect(sold).toBeChecked()
  await sold.uncheck()
  await expect(sold).not.toBeChecked()
  await closePopup(page)
  await switchPerson(page)
  await page.getByRole('button', { name: /^Eyad/ }).click()
  await openTab(page, 'Map')
  await openCar(page, /^GBA202, /)
  const groomerPopup = page.getByRole('dialog', { name: /^GBA202, / })
  await openEditDetails(groomerPopup)
  await expect(groomerPopup.getByRole('switch', { name: 'Sold' })).toBeDisabled()
  await expect(groomerPopup.getByText('Only sales and managers can change Sold or Unavailable.')).toBeVisible()
  await expect(groomerPopup.getByRole('link', { name: 'Send a job' })).toHaveCount(0)
})

test('a sold car is marked picked up after a question, and leaves the map', async ({ page }) => {
  await openMap(page, 'Rosie')
  await openCar(page, /^GBA303, /)
  const popup = page.getByRole('dialog', { name: /^GBA303, / })
  await expect(popup.getByRole('button', { name: 'Remove car' })).toHaveCount(0)
  await popup.getByRole('button', { name: 'Picked up' }).click()
  const ask = popup.getByRole('alertdialog')
  await expect(ask).toContainText('Mark GBA303 as picked up?')
  await expect(ask).toContainText('It leaves the yard and stays on the Cars page for 30 days.')
  await ask.getByRole('button', { name: 'Picked up' }).click()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(map(page).getByRole('button', { name: /^GBA303, / })).toHaveCount(0)
})

test('the Map pop-up shows the status but has no Needs groom and Ready pair: jobs change it (Phase 36)', async ({ page }) => {
  await openMap(page, 'Eyad')
  await openCar(page, /^GBA202, /)
  const popup = page.getByRole('dialog', { name: /^GBA202, / })
  const status = popup.getByRole('group', { name: 'Status of GBA202' })
  await expect(status).toContainText('Needs groom')
  await expect(status.getByRole('button')).toHaveCount(0)
})

test('on a phone the car panel is centred between the header and the tab bar, not a bottom sheet', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 640, 'phone width only')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openMap(page, 'Rosie')
  await openCar(page, /^GBA202, /)
  const box = (await page.getByRole('dialog', { name: /^GBA202, / }).boundingBox())!
  const tabs = (await page.getByRole('navigation', { name: 'Dashboards' }).boundingBox())!
  const view = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(8)
  expect(box.x + box.width).toBeLessThanOrEqual(view.width - 8)
  expect(box.y + box.height).toBeLessThanOrEqual(tabs.y)
  expect(box.y).toBeGreaterThan(40)
})
