import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 12, slice B: the Map tab is the map. It fits the screen, zooms, and never scrolls the page sideways. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

const viewBoxWidth = (page: Page) => page.evaluate(() => Number(document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox')!.split(' ')[2]))

for (const [name, width, height] of [
  ['phone', 375, 812],
  ['iPad portrait', 820, 1180],
  ['iPad landscape', 1180, 820],
] as const) {
  test(`${name} (${width}x${height}): the Map page does not scroll sideways, in light and dark, zoomed or not`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    await expect(page.getByRole('group', { name: /yard map$/ })).toBeVisible()
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      for (let step = 0; step < 2; step++) {
        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
        expect(fits, `${scheme} page scrolls sideways`).toBe(true)
        await page.getByRole('button', { name: 'Zoom in' }).click()
      }
      await page.getByRole('button', { name: 'Fit the whole yard' }).click()
    }
  })
}

test('+ zooms in, - zooms out and Fit goes back to the whole yard, and both stop at their ends', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  const fit = await viewBoxWidth(page)
  await expect(page.getByRole('button', { name: 'Fit the whole yard' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled()

  await page.getByRole('button', { name: 'Zoom in' }).click()
  expect(await viewBoxWidth(page)).toBeLessThan(fit)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const twice = await viewBoxWidth(page)
  await page.getByRole('button', { name: 'Zoom out' }).click()
  expect(await viewBoxWidth(page)).toBeGreaterThan(twice)

  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 6 && (await zoomIn.isEnabled()); i++) await zoomIn.click()
  expect(await viewBoxWidth(page)).toBeCloseTo(fit / 4, 1)
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeDisabled()

  await page.getByRole('button', { name: 'Fit the whole yard' }).click()
  expect(await viewBoxWidth(page)).toBeCloseTo(fit, 1)
})

test('the wheel zooms the map and not the page; a drag pans without opening a bay; a tap opens one', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse only')
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  const svg = page.getByRole('group', { name: /yard map$/ })
  const fit = await viewBoxWidth(page)
  const at = (await svg.boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.wheel(0, -400)
  await expect.poll(() => viewBoxWidth(page)).toBeLessThan(fit)
  const scrolled = await page.evaluate(() => window.scrollY)
  expect(scrolled).toBe(0)

  // A drag across a bay moves the map and does not open the car.
  const before = await page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox'))
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.down()
  await page.mouse.move(at.x + at.width / 2 + 80, at.y + at.height / 2 + 40, { steps: 6 })
  await page.mouse.up()
  expect(await page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox'))).not.toBe(before)
  await expect(page.getByRole('region', { name: 'Car details' })).toHaveCount(0)

  // A tap opens the bay, over the map; Escape closes it.
  await page.getByRole('button', { name: 'Fit the whole yard' }).click()
  await svg.getByRole('button').first().click()
  await expect(page.getByRole('region', { name: 'Car details' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('region', { name: 'Car details' })).toHaveCount(0)
})

test('a groomer lands on the Map after signing in', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await expect(page).toHaveURL(/\/yards$/)
  await expect(page.getByRole('heading', { name: 'Map', level: 1 })).toBeVisible()
  await openTab(page, 'My jobs')
  await expect(page).toHaveURL(/\/groomer$/)
})

for (const [name, width, height] of [
  ['iPad portrait', 820, 1180],
  ['iPad landscape', 1180, 820],
] as const) {
  test(`${name}: a link to a far bay puts it fully above the details sheet and inside the map`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await page.goto('/yards?yard=moorhouse&car=GBA303')
    const sheet = page.getByRole('region', { name: 'Car details' })
    await expect(sheet).toBeVisible()
    const bay = page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: /^GBA303/ }).locator('rect')
    const mapBox = page.getByRole('group', { name: 'Moorhouse yard map' })
    // The bay settles after the first measurement of the box, so poll until it is where it should be.
    await expect
      .poll(async () => {
        // Measured together each time: the page may scroll a little when focus moves into the sheet.
        const map = (await mapBox.boundingBox())!
        const b = (await bay.boundingBox())!
        const top = (await sheet.boundingBox())!.y
        return b.y + b.height <= top + 0.5 && b.x >= map.x && b.x + b.width <= map.x + map.width && b.y >= map.y
      })
      .toBe(true)
  })
}

test.describe('touch', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch (phone project) only')

  /** Real touches through Chromium (they become real pointer events). Each finger is {id, x, y}. */
  async function touches(page: Page) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', fingers: { id: number; x: number; y: number }[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map((f) => ({ x: f.x, y: f.y, id: f.id })) })
    return {
      pinchOut: async (cx: number, cy: number) => {
        await send('touchStart', [{ id: 1, x: cx - 20, y: cy }, { id: 2, x: cx + 20, y: cy }])
        for (let step = 1; step <= 6; step++) {
          const d = 20 + step * 12
          await send('touchMove', [{ id: 1, x: cx - d, y: cy }, { id: 2, x: cx + d, y: cy }])
        }
        await send('touchEnd', [])
      },
      drag: async (x: number, y: number, dx: number, dy: number) => {
        await send('touchStart', [{ id: 1, x, y }])
        for (let step = 1; step <= 6; step++) await send('touchMove', [{ id: 1, x: x + (dx * step) / 6, y: y + (dy * step) / 6 }])
        await send('touchEnd', [])
      },
    }
  }

  const viewBox = (page: Page) => page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox')!)

  test('a two-finger pinch zooms in, a one-finger drag pans without opening a bay, and a tap then opens one', async ({ page }) => {
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    const svg = page.getByRole('group', { name: /yard map$/ })
    const at = (await svg.boundingBox())!
    const cx = at.x + at.width / 2
    const cy = at.y + at.height / 2
    const fit = await viewBoxWidth(page)
    const touch = await touches(page)

    await touch.pinchOut(cx, cy)
    expect(await viewBoxWidth(page)).toBeLessThan(fit)
    await expect(page.getByRole('region', { name: 'Car details' })).toHaveCount(0)

    const before = await viewBox(page)
    await touch.drag(cx, cy, 50, 30)
    expect(await viewBox(page)).not.toBe(before)
    await expect(page.getByRole('region', { name: 'Car details' })).toHaveCount(0)

    await page.getByRole('button', { name: 'Fit the whole yard' }).click()
    // Chromium swallows the first tap after a touch drag (it ends the drag's momentum), so this one tap lands off the map.
    await page.getByRole('heading', { name: 'Map', level: 1 }).tap()
    await svg.getByRole('button', { name: /^GBA202/ }).tap()
    await expect(page.getByRole('region', { name: 'Car details' })).toBeVisible()
  })

  test('a pinch followed by a tap still opens the bay', async ({ page }) => {
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    const svg = page.getByRole('group', { name: /yard map$/ })
    const at = (await svg.boundingBox())!
    const touch = await touches(page)
    await touch.pinchOut(at.x + at.width / 2, at.y + at.height / 2)
    await page.getByRole('button', { name: 'Fit the whole yard' }).click()
    await svg.getByRole('button', { name: /^GBA202/ }).tap()
    await expect(page.getByRole('region', { name: 'Car details' })).toBeVisible()
  })
})
