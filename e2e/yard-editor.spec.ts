import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 6, task 1: Tracy and RJ change a yard's layout. Phase 12: the groomers can too. Phase 28: sales too (still not cars). */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

async function openEditor(page: Page, who: string) {
  await page.goto('/')
  await signInAs(page, who)
  await openTab(page, 'Map')
  await page.getByRole('link', { name: 'Edit layout' }).click()
  await expect(page.getByRole('heading', { name: 'Edit layout' })).toBeAttached()
}

/** Picks a section on the lot; its controls open by themselves on a phone. */
async function pickSection(page: Page, name: RegExp) {
  // By keyboard: the section's outline sits under its bays, so a tap lands on a bay (which also picks the section).
  await page.getByRole('button', { name }).focus()
  await page.keyboard.press('Enter')
}

const lot = (page: Page) => page.getByRole('group', { name: /^Preview of / })
const bays = (page: Page) => lot(page).locator('[data-bay]')

test('the editor is a page of just editing: no tab bar, a slim top bar, the lot fills the rest', async ({ page }) => {
  await openEditor(page, 'Tracy')
  await expect(page.getByRole('navigation', { name: 'Dashboards' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Close' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()
  await expect(page.getByText('Tap a section on the map to edit it.')).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('select a section, add a row and see the lot change; Undo; blocked move; Save persists', async ({ page }) => {
  await openEditor(page, 'Tracy')
  const before = await bays(page).count()
  await pickSection(page, /^Middle rows section/)
  await page.getByRole('button', { name: 'More rows' }).click()
  await expect(page.getByRole('group', { name: 'Rows' }).locator('output')).toHaveText('3')
  expect(await bays(page).count()).toBeGreaterThan(before)

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('group', { name: 'Rows' }).locator('output')).toHaveText('2')
  await expect(bays(page)).toHaveCount(before)

  // Somewhere the section cannot go: keep stepping an arrow until it is disabled.
  const left = page.getByRole('button', { name: 'Move left one bay' })
  for (let i = 0; i < 12 && (await left.isEnabled()); i++) await left.click()
  await expect(left).toBeDisabled()

  await page.getByRole('button', { name: 'More rows' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. The map is updated for everyone.')).toBeVisible()

  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await page.getByRole('link', { name: 'Edit layout' }).click()
  await pickSection(page, /^Middle rows section/)
  await expect(page.getByRole('group', { name: 'Rows' }).locator('output')).toHaveText('3')
})

test('leaving with unsaved changes asks first', async ({ page }) => {
  await openEditor(page, 'RJ')
  await pickSection(page, /^Middle rows section/)
  await page.getByRole('button', { name: 'More bays in each row' }).click()
  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page.getByText('Leave without saving?')).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page.getByRole('heading', { name: 'Edit layout' })).toBeAttached()
  await page.getByRole('link', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Leave' }).click()
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
})

test('a change that would strand a car is refused and links to the car', async ({ page }) => {
  await openEditor(page, 'Tracy')
  await page.goto('/yards/edit?yard=st-david')
  await pickSection(page, /^Middle rows section/)
  await page.getByRole('button', { name: 'Fewer rows' }).click()
  await expect(page.getByRole('group', { name: 'Rows' }).locator('output')).toHaveText('2')
  await expect(page.getByRole('link', { name: 'Open GBA525' })).toBeVisible()
})

test('a layout that breaks the rules cannot be saved', async ({ page }) => {
  await openEditor(page, 'RJ')
  await page.getByRole('button', { name: 'Add section' }).click()
  await page.getByLabel('Section letter').fill('L')
  await expect(page.getByRole('alert')).toHaveText('Two sections use the letter L. Give each section its own letter.')
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()
})

test('a new section letter that would strand a car is refused at once; there is no More fold', async ({ page }) => {
  await openEditor(page, 'Tracy')
  await pickSection(page, /^Middle rows section/)
  await expect(page.getByText('More', { exact: true })).toHaveCount(0)
  await page.getByLabel('Section letter').fill('N')
  await expect(page.getByRole('link', { name: 'Open GBA202' })).toBeVisible()
  await expect(page.getByLabel('Section letter')).toHaveValue('M')
})

test('name a bay, save, and see the name on the Map; the zoom buttons are in the editor', async ({ page }) => {
  await openEditor(page, 'Tracy')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show the whole yard' })).toBeVisible()
  await pickSection(page, /^Middle rows section/)
  await lot(page).getByRole('button', { name: /^Empty, middle row 2, bay 1/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByLabel('Bay name').fill('Wash')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. The map is updated for everyone.')).toBeVisible()
  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: 'Empty, Wash (M2-1)' })).toBeVisible()
})

test('sales can open and use the layout editor but still cannot add or move cars; Eyad can lay out a yard', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await expect(page.getByText('Only groomers can add or move cars.')).toBeVisible()
  // A free bay does not open the add-a-car form for sales.
  await page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: /^Empty, / }).first().click()
  await expect(page.getByText(/^Add a car/)).toHaveCount(0)
  await page.getByRole('link', { name: 'Edit layout' }).click()
  await expect(page.getByRole('heading', { name: 'Edit layout' })).toBeAttached()
  await expect(page).toHaveURL(/yards\/edit/)
  await pickSection(page, /^Middle rows section/)
  await expect(page.getByLabel('Section letter')).toBeVisible()

  // The editor has no header to switch person from.
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await page.getByRole('link', { name: 'Edit layout' }).click()
  await expect(page.getByRole('heading', { name: 'Edit layout' })).toBeAttached()
  await expect(page).toHaveURL(/yards\/edit/)
})

test('on a phone the whole yard fits the screen with no swipe hint, and a car far to the right is still reachable', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only')
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')
  const map = page.getByRole('group', { name: 'Moorhouse yard map' })
  await expect(map).toBeVisible()
  await expect(page.getByText('Swipe it sideways')).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  // The drawn map is the whole yard, inside its box.
  const inside = await page.evaluate(() => {
    const box = document.querySelector('svg[aria-label="Moorhouse yard map"]')!.getBoundingClientRect()
    return [...document.querySelectorAll('svg[aria-label="Moorhouse yard map"] [data-bay]')].every((r) => {
      const b = r.getBoundingClientRect()
      return b.left >= box.left - 1 && b.right <= box.right + 1
    })
  })
  expect(inside, 'every bay is inside the map').toBe(true)

  // A link to a car far to the right brings it into view, zoomed in.
  await page.goto('/yards?yard=moorhouse&car=GBA303')
  await expect(map.getByRole('button', { name: /^GBA303/ })).toBeInViewport()
})

test.describe('on an iPad (820 by 1180, touch)', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true })

  test('a groomer opens the yard editor: no sideways scroll, every visible control at least 44px', async ({ page }) => {
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await page.goto('/yards/edit')
    await expect(page.getByRole('heading', { name: 'Edit layout' })).toBeAttached()
    // With a section and a bay picked, so the letter, the Bay name box and the zoom buttons are all on screen.
    await page.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Bay name')).toBeVisible()
    await expectNoSidewaysScroll(page)
    const short = await page.evaluate(() =>
      [...document.querySelectorAll('main button, main select, main input, main a')]
        .filter((e) => {
          const b = e.getBoundingClientRect()
          return b.width > 0 && b.height < 43.5
        })
        .map((e) => e.textContent?.trim() || e.getAttribute('aria-label')),
    )
    expect(short).toEqual([])
  })
})
