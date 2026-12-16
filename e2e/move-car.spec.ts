import { expect, test, type Page } from '@playwright/test'
import { DEMO_KEY } from '../src/data/demoStore.ts'
import { dragOnMap, mapSettled, openTab, switchPerson } from './helpers.ts'

/** Phase 37: moving a car on the Map, by tapping and by press, hold and drag, on a laptop and a phone. GBA202 starts at Moorhouse M1-2. */

test.beforeEach(async ({ page }) => {
  test.slow()
  await page.goto('/')
  await switchPerson(page)
  // Sales: anyone signed in can move a car.
  await page.getByRole('button', { name: /^Rosie/ }).click()
  await openTab(page, 'Map')
  await mapSettled(page)
})

const map = (page: Page, yard = 'Moorhouse') => page.getByRole('group', { name: `${yard} yard map` })
const question = (page: Page, name: string) => page.getByRole('dialog', { name })
const banner = (page: Page) => page.getByText('Pick a bay for GBA202')
const car = (page: Page, where: string) => page.getByRole('button', { name: new RegExp(`^GBA202, .*, ${where}, `) })
const bayAt = async (page: Page, code: string) => {
  const b = (await page.locator(`[data-map] [data-bay="${code}"] > rect`).first().boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }
}
const startMove = async (page: Page) => {
  await car(page, 'middle row 1, bay 2').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true }).click()
  await expect(banner(page)).toBeFocused()
  await mapSettled(page)
}

test('Move in the pop-up, a free bay, then Move again: the car is there, focus is on it and the result is announced', async ({ page }) => {
  await startMove(page)
  // A taken bay can't be picked.
  const taken = map(page).getByRole('button', { name: 'Moorhouse, row 1, bay 4, taken by GBD115' })
  await expect(taken).toHaveAttribute('aria-disabled', 'true')
  await taken.click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // The keyboard picks a bay too.
  await map(page).getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' }).press('Enter')
  await question(page, 'Move GBA202 from M1-2 to M2-1?').getByRole('button', { name: 'Move' }).click()
  await expect(car(page, 'middle row 2, bay 1')).toBeFocused()
  await expect(page.locator('[aria-live="polite"]').getByText('GBA202 is now in M2-1.')).toBeAttached()
  await expect(banner(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Empty, middle row 1, bay 2' })).toHaveCount(1)
})

test('the yard tabs keep the move going, so a car can go to the other yard', async ({ page }) => {
  await startMove(page)
  await page.getByRole('button', { name: 'St David St', exact: true }).click()
  await expect(banner(page)).toBeVisible()
  await map(page, 'St David St').getByRole('button', { name: 'St David St, middle row 1, bay 2, free' }).click()
  await question(page, 'Move GBA202 from Moorhouse M1-2 to St David St M1-2?').getByRole('button', { name: 'Move' }).click()
  await expect(map(page, 'St David St').getByRole('button', { name: /^GBA202, / })).toBeFocused()
})

test('Cancel and Escape leave the car where it was', async ({ page }) => {
  await startMove(page)
  await map(page).getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(banner(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(banner(page)).toHaveCount(0)
  await expect(car(page, 'middle row 1, bay 2')).toBeFocused()

  await startMove(page)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(car(page, 'middle row 1, bay 2')).toBeFocused()
})

test("a car someone else has moved since is refused in the database's words, and shows where it really is", async ({ page }) => {
  await startMove(page)
  await map(page).getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' }).click()
  const ask = question(page, 'Move GBA202 from M1-2 to M2-1?')
  await expect(ask).toBeVisible()
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key)!)
    s.cars.find((c: { rego: string }) => c.rego === 'GBA202').slot = 'M1-3'
    localStorage.setItem(key, JSON.stringify(s))
  }, DEMO_KEY)
  await ask.getByRole('button', { name: 'Move' }).click()
  await expect(page.getByRole('alert')).toContainText('GBA202 has moved since. Look again.')
  await expect(map(page).getByRole('button', { name: "Moorhouse, middle row 1, bay 3, this car's bay" })).toBeVisible()
  await expect(map(page).getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' })).toBeVisible()
})

test('press, hold and drag to a free bay: it says where it would drop, asks, then moves', async ({ page, isMobile }) => {
  const [from, to] = [await bayAt(page, 'M1-2'), await bayAt(page, 'M2-1')]
  const readout = page.locator('[data-readout]')
  // Dropped near the bay's end, over its number's edge, not dead centre: it still snaps.
  await dragOnMap(page, isMobile, from, { x: to.x, y: to.y + to.h * 0.4 }, { grab: 'rest', mid: () => expect(readout).toHaveText('Drop in M2-1') })
  const ask = question(page, 'Move GBA202 from M1-2 to M2-1?')
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(car(page, 'middle row 1, bay 2')).toBeFocused()

  await dragOnMap(page, isMobile, from, to, { grab: 'rest' })
  await ask.getByRole('button', { name: 'Move' }).click()
  await expect(car(page, 'middle row 2, bay 1')).toBeFocused()
})

test('dropped on a taken bay, the car goes back and nothing is asked', async ({ page, isMobile }) => {
  await dragOnMap(page, isMobile, await bayAt(page, 'M1-2'), await bayAt(page, 'R1-4'), { grab: 'rest', mid: () => expect(page.locator('[data-readout]')).toHaveText('Drop on a free bay') })
  await expect(page.locator('[aria-live="polite"]').getByText('GBA202 was not moved.')).toBeAttached()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(car(page, 'middle row 1, bay 2')).toBeVisible()
  await expect(car(page, 'middle row 1, bay 2').locator('use')).toHaveCSS('opacity', '1')
})

test('a quick drag that starts on a car pans the map and lifts nothing', async ({ page, isMobile }) => {
  const viewBox = () => map(page).getAttribute('viewBox')
  const before = await viewBox()
  const from = await bayAt(page, 'M1-2')
  await dragOnMap(page, isMobile, from, { x: from.x + 60, y: from.y + 30 }, { grab: 'pan', steps: 6 })
  await expect.poll(viewBox).not.toBe(before)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

// Not a check: `PHASE37_SHOTS=docs/handoffs/screens/phase-37 npx playwright test --project=desktop move-car` also writes the pictures.
const shots = process.env.PHASE37_SHOTS
for (const scheme of ['light', 'dark'] as const)
  for (const [width, height] of [[1280, 900], [375, 812]])
    test(`pictures: ${width} ${scheme}`, async ({ page }, info) => {
      test.skip(!shots || info.project.name !== 'desktop')
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width, height })
      await mapSettled(page)
      const snap = async (name: string) => void (await page.screenshot({ path: `${shots}/${width}-${scheme}-move-${name}.png`, animations: 'disabled' }))
      await page.locator('[data-map]').scrollIntoViewIfNeeded()
      const [from, free, taken] = [await bayAt(page, 'M1-2'), await bayAt(page, 'M2-1'), await bayAt(page, 'R1-4')]
      await dragOnMap(page, false, from, taken, { grab: 'rest', mid: () => snap('held-taken') })
      await dragOnMap(page, false, from, free, { grab: 'rest', mid: () => snap('held') })
      await expect(page.getByRole('dialog')).toBeVisible()
      await snap('confirm')
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
      await startMove(page)
      await snap('pick')
    })
