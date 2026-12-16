import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Dashboards' }).getByRole('link')

test('the Cars page sorts by a heading, reverses, and opens a car in its panel', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop')
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openTab(page, 'Cars')
  await expect(page).toHaveURL(/\/cars$/)
  const table = page.getByRole('table')
  await expect(table.getByRole('columnheader')).toHaveText(['Rego', 'Stock number', 'Colour', 'Make and model', 'Body type', 'Status', 'Notes', 'Photo', 'Where', 'Last change'])
  const colour = table.getByRole('columnheader', { name: 'Colour' })
  await colour.getByRole('button').click()
  await expect(colour).toHaveAttribute('aria-sort', 'ascending')
  await colour.getByRole('button').click()
  await expect(colour).toHaveAttribute('aria-sort', 'descending')
  const first = table.getByRole('row').nth(1)
  const rego = (await first.getByRole('cell').first().textContent())?.replace(/^Stock/, '') ?? ''
  await first.click()
  // Phase 38: a row opens the car's panel over the Cars page; See on Map goes to the bay.
  const panel = page.getByRole('dialog')
  await expect(panel).toBeVisible()
  await expect(page).toHaveURL(/\/cars$/)
  await panel.getByRole('link', { name: 'See on Map' }).click()
  await expect(page).toHaveURL(new RegExp(`/yards\\?.*car=${rego}`))
})

test('the columns a person chooses are still chosen after a reload', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop')
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openTab(page, 'Cars')
  await page.getByRole('button', { name: 'Columns' }).click()
  await page.getByRole('checkbox', { name: 'Body type' }).uncheck()
  await expect(page.getByRole('columnheader', { name: 'Body type' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.reload()
  if (!(await page.getByRole('table').isVisible())) await signInAs(page, 'Tracy')
  await expect(page.getByRole('columnheader', { name: 'Colour' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Body type' })).toHaveCount(0)
  // A right-click on a heading opens the same chooser.
  await page.getByRole('columnheader', { name: 'Status' }).getByRole('button').click({ button: 'right' })
  await expect(page.getByRole('checkbox', { name: 'Body type' })).not.toBeChecked()
})

test('a groomer has My jobs, Map, Cars and Calendar, and /office sends them to My jobs', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await expect(tabs(page)).toHaveText(['My jobs', 'Map', 'Cars', 'Calendar'])
  await page.goto('/office')
  await expect(page).toHaveURL(/\/groomer$/)
})

test('Add a car on the Cars page opens the form, and a new car shows in the list', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openTab(page, 'Cars')
  await page.getByRole('button', { name: 'Add a car' }).click()
  const panel = page.getByRole('dialog', { name: 'Add a car' })
  await panel.getByRole('radio', { name: 'Used' }).click()
  await panel.getByLabel('Rego').fill('ZZ777')
  await panel.getByLabel('Make and model').fill('Toyota Yaris')
  await panel.getByRole('combobox', { name: 'Colour' }).fill('Blue')
  await panel.getByRole('option', { name: 'Blue', exact: true }).click()
  await panel.getByRole('button', { name: 'Add car' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('searchbox', { name: 'Search cars' }).fill('ZZ777')
  await expect(page.getByText('ZZ777').first()).toBeVisible()
})

test('the office tabs include Cars after Map', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await expect(tabs(page)).toHaveText(['Office', 'Map', 'Cars', 'Calendar', 'Reports', 'Staff'])
})

// Not a check: `PHASE35_SHOTS=docs/handoffs/screens/phase-35 npx playwright test cars-page` writes the Cars page pictures.
const shots = process.env.PHASE35_SHOTS
for (const scheme of ['light', 'dark'] as const)
  for (const [size, viewport] of [['laptop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const)
    test(`pictures: ${scheme} ${size}`, async ({ page }) => {
      test.skip(!shots || test.info().project.name !== 'desktop')
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.setViewportSize(viewport)
      const shot = (name: string) => page.screenshot({ path: `${shots}/${name}-${size}-${scheme}.png`, fullPage: true, animations: 'disabled' })
      await page.goto('/')
      await signInAs(page, 'Tracy')
      await shot('tabs-office')
      await openTab(page, 'Cars')
      await expect(page.getByRole('searchbox', { name: 'Search cars' })).toBeVisible()
      await shot('cars-a-default')
      await page.getByRole('button', { name: 'Add a car' }).click()
      await expect(page.getByRole('dialog', { name: 'Add a car' })).toBeVisible()
      await shot('cars-f-add')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      if (size === 'laptop') {
        const colour = page.getByRole('columnheader', { name: 'Colour' }).getByRole('button')
        await colour.click()
        await shot('cars-b-sorted')
        await colour.click()
        await shot('cars-c-reversed')
      }
      await page.getByRole('button', { name: 'Columns' }).click()
      await shot('cars-d-chooser')
      for (const c of ['Stock number', 'Make and model', 'Body type', 'Notes', 'Last change']) await page.getByRole('checkbox', { name: c }).uncheck()
      await page.keyboard.press('Escape')
      await shot('cars-e-fewer')
      await page.goto('/')
      await switchPerson(page)
      await page.getByRole('button', { name: /^Eyad/ }).click()
      await shot('tabs-groomer')
    })
