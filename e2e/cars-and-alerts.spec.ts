import { expect, test, type Page } from '@playwright/test'

/** Phase 5: rego search, car status on the yard maps, and live alerts between two people. */

async function signInAs(page: Page, name: string) {
  const switcher = page.getByRole('button', { name: 'Switch person' })
  if (await switcher.isVisible()) await switcher.click()
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search the yards' })
const results = (page: Page) => page.getByRole('list', { name: 'Matching cars' })

test('search finds a car by part of its rego and opens its bay; no match offers a job', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')

  await search(page).fill('gbb5')
  const result = results(page).getByRole('link', { name: /GBB505/ })
  await expect(result).toContainText('Moorhouse, row 1, bay 3')
  await expect(result).toContainText('Ready')
  await expectNoSidewaysScroll(page)
  await result.click()
  await expect(page).toHaveURL(/\/office\?yard=moorhouse&car=GBB505$/)
  await expect(page.getByRole('button', { name: 'Moorhouse', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /^GBB505, row 1, bay 3/ })).toHaveAttribute('aria-pressed', 'true')

  await search(page).fill('zz 9')
  await expect(page.getByText('No car with that rego in the yards.')).toBeVisible()
  await page.getByRole('link', { name: 'Send a job for ZZ9 anyway' }).click()
  await expect(page.getByRole('form', { name: 'New task' }).getByLabel('Rego')).toHaveValue('ZZ9')
})

test('Eyad sets a car on hold, Rosie marks it sold, and the yard counts follow', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  const counts = page.getByRole('list', { name: 'Cars in each yard' })
  await expect(counts).toContainText('Main: 2 ready, 1 needs a groom, 1 sold, awaiting pickup, 1 on hold')

  await search(page).fill('GBA202')
  await results(page).getByRole('link', { name: /GBA202/ }).click()
  const status = page.getByRole('group', { name: 'Status of GBA202' })
  await status.getByRole('button', { name: 'On hold' }).click()
  await expect(status.getByRole('button', { name: 'On hold' })).toHaveAttribute('aria-pressed', 'true')
  await expect(counts).toContainText('Main: 2 ready, 1 sold, awaiting pickup, 2 on hold')
  await expect(page.getByRole('button', { name: 'GBA202, middle row 1, bay 2, On hold' })).toBeVisible()
  await expectNoSidewaysScroll(page)

  // The office can only mark it sold.
  await signInAs(page, 'Rosie')
  await search(page).fill('GBA202')
  await results(page).getByRole('link', { name: /GBA202/ }).click()
  await page.getByRole('button', { name: 'Mark as sold' }).click()
  await expect(page.getByRole('button', { name: 'Mark as sold' })).toHaveCount(0)
  await expect(counts).toContainText('Main: 2 ready, 2 sold, awaiting pickup, 1 on hold')
})

test('Eyad hears about a new job from another tab; Rosie hears when it starts and finishes, and the car turns Ready', async ({ context }) => {
  const office = await context.newPage()
  const groomer = await context.newPage()
  await office.goto('/')
  await signInAs(office, 'Rosie')
  await groomer.goto('/')
  await signInAs(groomer, 'Eyad')

  await office.getByLabel('Rego').fill('GBB616')
  await office.getByLabel('Priority').selectOption('high')
  await office.locator('select[name="for"]').selectOption({ label: 'Any groomer' })
  await office.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(groomer.getByText('Urgent job from Rosie: Groom car GBB616')).toBeVisible()
  // Nobody hears about their own actions.
  await expect(office.getByText(/Urgent job from Rosie/)).toHaveCount(0)

  await groomer.getByRole('article', { name: 'Groom car GBB616' }).getByRole('button', { name: "I'm on it" }).click()
  await expect(office.getByText("Eyad's on GBB616")).toBeVisible()
  await groomer.getByRole('button', { name: 'Finish' }).click()
  await groomer.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(office.getByText('Eyad finished Groom car GBB616')).toBeVisible()
  await expect(office.getByRole('button', { name: 'GBB616, row 2, bay 2, Ready' })).toHaveCount(0) // on Main's map: not shown
  await office.getByRole('button', { name: 'Moorhouse', exact: true }).click()
  await expect(office.getByRole('button', { name: 'GBB616, row 2, bay 2, Ready' })).toBeVisible()

  await office.getByText('Eyad finished Groom car GBB616').locator('..').getByRole('button', { name: 'Dismiss alert' }).click()
  await expect(office.getByText('Eyad finished Groom car GBB616')).toHaveCount(0)
})
