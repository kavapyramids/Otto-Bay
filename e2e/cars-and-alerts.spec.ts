import { expect, test, type Page } from '@playwright/test'
import { findRego, openTab, sendJob, switchPerson } from './helpers.ts'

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
  await expect(page.getByRole('form', { name: 'Send a job' }).getByLabel('Rego')).toHaveValue('ZZ9')
})

test('Rosie sets a car on hold and sold (a groomer cannot), and the car list by status follows', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  // Phase 35: Sold and On hold are flags only sales and managers set, so the groomer's pop-up has just Needs groom and Ready.
  await findRego(page, 'GBA202')
  await results(page).getByRole('link', { name: /GBA202/ }).click()
  await expect(page.getByRole('group', { name: 'Status of GBA202' }).getByRole('button', { name: 'On hold' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')
  // Phase 31: the list beside the map is by status, so a car moves section when its status changes.
  const section = (title: string) => page.getByRole('region', { name: new RegExp(`^${title}, \\d+ cars?$`) })
  await expect(section('Needs groom').getByRole('link', { name: /^GBA202/ })).toBeVisible()
  await expect(section('On hold').getByRole('link', { name: /^GBA202/ })).toHaveCount(0)

  await findRego(page, 'GBA202')
  await results(page).getByRole('link', { name: /GBA202/ }).click()
  const status = page.getByRole('group', { name: 'Status of GBA202' })
  await status.getByRole('button', { name: 'On hold' }).click()
  await expect(status.getByRole('button', { name: 'On hold' })).toHaveAttribute('aria-pressed', 'true')
  await expect(section('On hold').getByRole('link', { name: /^GBA202/ })).toBeVisible()
  await expect(section('Needs groom').getByRole('link', { name: /^GBA202/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'GBA202, Red hatch, middle row 1, bay 2, On hold' })).toBeVisible()
  await expectNoSidewaysScroll(page)

  // Sold is a flag beside On hold, and wins on the Map: Rosie marks it sold too.
  const rosieStatus = page.getByRole('group', { name: 'Status of GBA202' })
  await rosieStatus.getByRole('button', { name: 'Sold' }).click()
  await expect(rosieStatus.getByRole('button', { name: 'Sold' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(section('Sold, awaiting pickup').getByRole('link', { name: /^GBA202/ })).toBeVisible()
  await expect(section('On hold').getByRole('link', { name: /^GBA202/ })).toHaveCount(0)
})

test('Eyad hears about a new job from another tab; Rosie hears once, when the groom makes the car Ready', async ({ context }) => {
  const office = await context.newPage()
  const groomer = await context.newPage()
  await office.goto('/')
  await signInAs(office, 'Rosie')
  await groomer.goto('/')
  await signInAs(groomer, 'Eyad')
  await openTab(groomer, 'My jobs') // a groomer lands on My jobs

  await sendJob(office, 'GBB616', 'Any groomer', 'high')
  await expect(groomer.getByText('Urgent job from Rosie: Groom car GBB616')).toBeVisible()
  // Nobody hears about their own actions.
  await expect(office.getByText(/Urgent job from Rosie/)).toHaveCount(0)

  await groomer.getByRole('article', { name: 'Groom car GBB616' }).getByRole('button', { name: "I'm on it" }).click()
  const toasts = office.locator('[aria-live="polite"]')
  // Phase 33: taking or starting a job no longer alerts the asker.
  await expect(groomer.getByRole('button', { name: 'Finish' })).toBeVisible()
  await expect(toasts.getByText(/GBB616/)).toHaveCount(0)
  await groomer.getByRole('button', { name: 'Finish' }).click()
  await groomer.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  // The groom made the car Ready: one alert, "GBB616 is ready", never also "Eyad finished ...".
  await expect(toasts.getByText('GBB616 is ready')).toBeVisible()
  await expect(toasts.getByText(/Eyad finished/)).toHaveCount(0)
  await toasts.getByText('GBB616 is ready').locator('..').getByRole('button', { name: 'Dismiss alert' }).click()
  await expect(toasts.getByText('GBB616 is ready')).toHaveCount(0)
  await expect(office.getByRole('button', { name: 'GBB616, Silver hatch, row 2, bay 2, Ready' })).toHaveCount(0) // the office board has no map
  // Any alert still up sits over the logo, clear of the Map page's yard buttons.
  await openTab(office, 'Map')
  await office.getByRole('button', { name: 'Moorhouse', exact: true }).click()
  await expect(office.getByRole('button', { name: 'GBB616, Silver hatch, row 2, bay 2, Ready' })).toBeVisible()
})
