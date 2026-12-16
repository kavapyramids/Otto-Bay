import { expect, test, type Page } from '@playwright/test'
import { findRego, openEditDetails, openTab, sendJob, switchPerson } from './helpers.ts'

/** Phase 5: rego search, car status on the yard maps, and live alerts between two people. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  // The header draws at "/" a moment before the app moves on to the dashboard, and moving on closes the phone search
  // row. Wait for the dashboard so the search is never opened in that gap.
  await expect(page.getByRole('heading', { level: 1, name: /^(Office|My jobs|Map|Groomers' jobs)$/ })).toBeVisible()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

const results = (page: Page) => page.getByRole('list', { name: 'Matching cars' })

test('search finds a car by part of its rego and opens its bay; no match offers a job', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')

  await findRego(page, 'gbb5')
  const result = results(page).getByRole('link', { name: /GBB505/ })
  await expect(result).toContainText('Moorhouse, row 1, bay 3')
  await expect(result).toContainText('Ready')
  await expectNoSidewaysScroll(page)
  await result.click()
  await expect(page).toHaveURL(/\/yards\?yard=moorhouse&car=GBB505$/)
  await expect(page.getByRole('button', { name: 'Moorhouse', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /^GBB505, Silver SUV, row 1, bay 3/ })).toHaveAttribute('aria-pressed', 'true')

  await findRego(page, 'zz 9')
  await expect(page.getByText('No car with that rego in the yards.')).toBeVisible()
  await page.getByRole('link', { name: 'Send a job for ZZ9 anyway' }).click()
  await expect(page.getByRole('form', { name: 'Send a job' }).getByLabel('Car', { exact: true })).toHaveValue('ZZ9')
})

test('Rosie sets a car unavailable and sold (a groomer cannot), and the car list by status follows', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  // Phase 35: Sold and Unavailable are switches only sales and managers can flip, so the groomer's are greyed.
  await findRego(page, 'GBA202')
  await results(page).getByRole('link', { name: /GBA202/ }).click()
  await openEditDetails(page.getByRole('dialog'))
  await expect(page.getByRole('switch', { name: 'Sold' })).toBeDisabled()
  await expect(page.getByRole('switch', { name: 'Unavailable' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')
  // Phase 37: a status picked in the key shows only those cars in the panels under the map, so a car moves when its status changes.
  const pick = (status: string) => page.getByRole('group', { name: 'Show cars by status' }).getByRole('button', { name: new RegExp(`^${status}, \\d+ cars?$`) }).click()
  const line = page.getByRole('region', { name: /^Moorhouse, / }).getByRole('link', { name: /^GBA202/ })
  await pick('Needs groom')
  await expect(line).toBeVisible()
  await pick('Unavailable')
  await expect(line).toHaveCount(0)

  await findRego(page, 'GBA202')
  await results(page).getByRole('link', { name: /GBA202/ }).click()
  await openEditDetails(page.getByRole('dialog'))
  await page.getByRole('switch', { name: 'Unavailable' }).check()
  await expect(page.getByRole('button', { name: 'GBA202, Red hatch, middle row 1, bay 2, Unavailable' })).toBeVisible()
  await expectNoSidewaysScroll(page)

  // Sold is a flag beside Unavailable, and wins on the Map: Rosie marks it sold too.
  await page.getByRole('switch', { name: 'Sold' }).click()
  await page.getByRole('dialog', { name: 'Mark as sold' }).getByRole('button', { name: 'Mark as sold' }).click()
  await expect(page.getByRole('dialog', { name: 'Mark as sold' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await pick('Sold, needs groom')
  await expect(line).toBeVisible()
  await expect(line.getByRole('img', { name: 'Sold, needs groom' })).toBeVisible()
  await pick('Unavailable')
  await expect(line).toHaveCount(0)
})

test('Eyad hears about a new job from another tab; Rosie hears once, when the groom makes the car Ready', async ({ context }) => {
  const office = await context.newPage()
  const groomer = await context.newPage()
  await office.goto('/')
  await signInAs(office, 'Rosie')
  await groomer.goto('/')
  await signInAs(groomer, 'Eyad')
  await openTab(groomer, 'My jobs') // a groomer lands on My jobs

  // GBA202: GBB616 has a sample Groom job waiting, and a second one is refused (Phase 36).
  await sendJob(office, 'GBA202', 'Any groomer', 'high')
  await expect(groomer.getByText('Urgent job from Rosie: Groom car GBA202')).toBeVisible()
  // Nobody hears about their own actions.
  await expect(office.getByText(/Urgent job from Rosie/)).toHaveCount(0)

  await groomer.getByRole('article', { name: 'Groom car GBA202' }).getByRole('button', { name: "I'm on it" }).click()
  const toasts = office.locator('[aria-live="polite"]')
  // Phase 33: taking or starting a job no longer alerts the asker.
  await expect(groomer.getByRole('button', { name: 'Finish', exact: true })).toBeVisible()
  await expect(toasts.getByText(/GBA202/)).toHaveCount(0)
  await groomer.getByRole('button', { name: 'Finish', exact: true }).click()
  await groomer.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  // The groom made the car Ready: one alert, "GBA202 is ready", never also "Eyad finished ...".
  await expect(toasts.getByText('GBA202 is ready')).toBeVisible()
  await expect(toasts.getByText(/Eyad finished/)).toHaveCount(0)
  await toasts.getByText('GBA202 is ready').locator('..').getByRole('button', { name: 'Dismiss alert' }).click()
  await expect(toasts.getByText('GBA202 is ready')).toHaveCount(0)
  await expect(office.getByRole('button', { name: 'GBA202, Red hatch, middle row 1, bay 2, Ready' })).toHaveCount(0) // the office board has no map
  // Any alert still up sits over the logo, clear of the Map page's yard buttons.
  await openTab(office, 'Map')
  await office.getByRole('button', { name: 'Moorhouse', exact: true }).click()
  await expect(office.getByRole('button', { name: 'GBA202, Red hatch, middle row 1, bay 2, Ready' })).toBeVisible()
})
