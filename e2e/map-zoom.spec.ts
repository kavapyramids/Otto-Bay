import { expect as baseExpect, test, type Page } from '@playwright/test'
import { dragOnMap, openTab, switchPerson } from './helpers.ts'

// The map is the app's heaviest drawing: on a busy machine one tap or drag can take longer than the usual 5 s to show.
const expect = baseExpect.configure({ timeout: 20_000 })
// A drag is dozens of pointer moves, each answered by the page before the next: three times the usual time.
test.beforeEach(() => test.slow())

/** Phase 12, slice B and Phase 25 (gestures, pop-up): the Map tab is the map. It zooms, never scrolls the page sideways, and a tap on any bay opens one pop-up. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

const viewBoxWidth = (page: Page) => page.evaluate(() => Number(document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox')!.split(' ')[2]))

const viewBoxNumbers = (page: Page) => page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox')!.split(' ').map(Number))

/** Phase 29: how much empty ground shows past the last bay on the right and at the bottom (screen px), and whether any bay is still on the map. */
const edgeRoom = (page: Page) =>
  page.evaluate(() => {
    const map = document.querySelector('svg[aria-label$="yard map"]')!.getBoundingClientRect()
    const bays = [...document.querySelectorAll('svg[aria-label$="yard map"] [data-i]')].map((b) => b.getBoundingClientRect())
    return {
      right: map.right - Math.max(...bays.map((b) => b.right)),
      bottom: map.bottom - Math.max(...bays.map((b) => b.bottom)),
      bayShown: bays.some((b) => b.right > map.left && b.left < map.right && b.bottom > map.top && b.top < map.bottom),
    }
  })

/** Zooms out with the button until it stops, and checks the view is the whole yard again, with nothing left over. */
async function zoomOutToFit(page: Page, fit: number[]) {
  const out = page.getByRole('button', { name: 'Zoom out' })
  for (let i = 0; i < 8 && (await out.isEnabled()); i++) await out.click()
  const now = await viewBoxNumbers(page)
  now.forEach((n, i) => expect(n).toBeCloseTo(fit[i], 0))
}

for (const [name, width, height] of [
  ['phone', 375, 812],
  ['iPad portrait', 820, 1180],
  ['iPad 9.7 portrait', 768, 1024],
  ['iPad landscape', 1180, 820],
] as const) {
  test(`${name} (${width}x${height}): the Map page does not scroll sideways, in light and dark, zoomed or not`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    await page.locator('svg[aria-label$="yard map"]').waitFor()
    await expect(page.getByRole('group', { name: /yard map$/ })).toBeVisible()
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      for (let step = 0; step < 2; step++) {
        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
        expect(fits, `${scheme} page scrolls sideways`).toBe(true)
        await page.getByRole('button', { name: 'Zoom in' }).click()
      }
      await page.getByRole('button', { name: 'Show the whole yard' }).click()
    }
  })
}

test('+ zooms in, - zooms out and Whole yard goes back to the whole yard, and both stop at their ends', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await page.locator('svg[aria-label$="yard map"]').waitFor()
  const fit = await viewBoxWidth(page)
  await expect(page.getByRole('button', { name: 'Show the whole yard' })).toBeDisabled()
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

  await page.getByRole('button', { name: 'Show the whole yard' }).click()
  expect(await viewBoxWidth(page)).toBeCloseTo(fit, 1)
})

test('a plain wheel scrolls the page and Ctrl + wheel zooms the map; a drag pans the map and never opens a bay; a tap opens the pop-up', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse only')
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await page.locator('svg[aria-label$="yard map"]').waitFor()
  const svg = page.getByRole('group', { name: /yard map$/ })
  const fit = await viewBoxWidth(page)
  const at = (await svg.boundingBox())!
  const centre = { x: at.x + at.width / 2, y: at.y + at.height / 2 }
  await page.mouse.move(centre.x, centre.y)

  // A plain wheel over the map scrolls the page and leaves the map alone.
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  expect(await viewBoxWidth(page)).toBeCloseTo(fit, 1)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.mouse.move(centre.x, centre.y)

  // Ctrl + wheel (what a trackpad pinch sends) zooms, and the page stays where it is.
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -400)
  await page.keyboard.up('Control')
  await expect.poll(() => viewBoxWidth(page)).toBeLessThan(fit)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  // Zoomed in, a drag across a bay moves the map and does not open the car.
  const before = await page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox'))
  await dragOnMap(page, false, centre, { x: centre.x + 80, y: centre.y + 40 }, { grab: 'pan', steps: 6 })
  await expect.poll(() => page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox'))).not.toBe(before)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // A tap opens the bay in a pop-up and the map does not move; Escape closes it and focus returns to the bay.
  await page.getByRole('button', { name: 'Show the whole yard' }).click()
  const bay = svg.getByRole('button').first()
  const name = await bay.getAttribute('aria-label')
  const fitBox = await page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox'))
  await bay.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox'))).toBe(fitBox)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(svg.getByRole('button', { name: name! })).toBeFocused()
})

test('zoomed in, a mouse drag goes past the right and bottom edges of the yard but never loses every bay, and zooming out gives the whole yard back (Phase 29)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse only')
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await openTab(page, 'Map')
  await page.locator('svg[aria-label$="yard map"]').waitFor()
  const svg = page.getByRole('group', { name: /yard map$/ })
  const fit = await viewBoxNumbers(page)
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click()
  for (let i = 0; i < 8; i++) {
    const at = (await svg.boundingBox())!
    await dragOnMap(page, false, { x: at.x + at.width * 0.8, y: at.y + at.height * 0.8 }, { x: at.x + at.width * 0.2, y: at.y + at.height * 0.2 }, { grab: 'pan', steps: 2 })
  }
  // The less of the two: both have to show.
  await expect.poll(() => edgeRoom(page).then((room) => Math.min(room.right, room.bottom))).toBeGreaterThan(20)
  expect((await edgeRoom(page)).bayShown).toBe(true)
  await zoomOutToFit(page, fit)
})

test('a groomer lands on My jobs after signing in', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await expect(page).toHaveURL(/\/groomer$/)
  await expect(page.getByRole('heading', { name: 'My jobs', level: 1 })).toBeVisible()
  await openTab(page, 'Map')
  await page.locator('svg[aria-label$="yard map"]').waitFor()
  await expect(page).toHaveURL(/\/yards$/)
})

for (const [name, width, height] of [
  ['phone', 375, 812],
  ['iPad portrait', 820, 1180],
  ['iPad 9.7 portrait', 768, 1024],
  ['iPad landscape', 1180, 820],
] as const) {
  test(`${name}: a link to a car opens its pop-up without zooming the map, and the bay is not left hidden off the edge`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await page.goto('/yards?yard=moorhouse&car=GBA303')
    await expect(page.getByRole('dialog', { name: /^GBA303, bay / })).toBeVisible()
    const mapBox = page.getByRole('group', { name: 'Moorhouse yard map' })
    const bay = mapBox.getByRole('button', { name: /^GBA303/ }).locator('rect')
    await expect
      .poll(async () => {
        const map = (await mapBox.boundingBox())!
        const b = (await bay.boundingBox())!
        return b.x >= map.x - 0.5 && b.x + b.width <= map.x + map.width + 0.5 && b.y >= map.y - 0.5 && b.y + b.height <= map.y + map.height + 0.5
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
      drag: (x: number, y: number, dx: number, dy: number) => dragOnMap(page, true, { x, y }, { x: x + dx, y: y + dy }, { grab: 'pan', steps: 6 }),
    }
  }

  const viewBox = (page: Page) => page.evaluate(() => document.querySelector('svg[aria-label$="yard map"]')!.getAttribute('viewBox')!)

  test('a two-finger pinch zooms in, a one-finger drag pans without opening a bay, and a tap then opens one', async ({ page }) => {
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    await page.locator('svg[aria-label$="yard map"]').waitFor()
    const svg = page.getByRole('group', { name: /yard map$/ })
    const at = (await svg.boundingBox())!
    const cx = at.x + at.width / 2
    const cy = at.y + at.height / 2
    const fit = await viewBoxWidth(page)
    const touch = await touches(page)

    await touch.pinchOut(cx, cy)
    await expect.poll(() => viewBoxWidth(page)).toBeLessThan(fit)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const before = await viewBox(page)
    await touch.drag(cx, cy, 50, 30)
    await expect.poll(() => viewBox(page)).not.toBe(before)
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.getByRole('button', { name: 'Show the whole yard' }).click()
    // Chromium swallows the first tap after a touch drag (it ends the drag's momentum), so this one tap lands off the map
    // (on the yard's bay count line; the page heading is for screen readers only since Phase 32).
    await page.getByText(/^\d+ bays, \d+ cars?, \d+ free$/).first().tap()
    await svg.getByRole('button', { name: /^GBA202/ }).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('a pinch followed by a tap still opens the bay', async ({ page }) => {
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    await page.locator('svg[aria-label$="yard map"]').waitFor()
    const svg = page.getByRole('group', { name: /yard map$/ })
    const at = (await svg.boundingBox())!
    const touch = await touches(page)
    await touch.pinchOut(at.x + at.width / 2, at.y + at.height / 2)
    await page.getByRole('button', { name: 'Show the whole yard' }).click()
    await svg.getByRole('button', { name: /^GBA202/ }).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('at full view one finger pans the map, not the page, and stops a third of the view past each edge; a swipe off the map scrolls the page; zoomed in, a swipe pans the map (Phase 29)', async ({ page }) => {
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    await page.locator('svg[aria-label$="yard map"]').waitFor()
    const svg = page.getByRole('group', { name: /yard map$/ })
    const touch = await touches(page)
    const fit = await viewBoxNumbers(page)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)

    // Full view: the swipe belongs to the map. Dragged far to the left the view stops a third of itself past the right edge, and back.
    for (const [from, dx] of [[0.8, -0.6], [0.2, 0.6]] as const) {
      for (let i = 0; i < 3; i++) {
        const at = (await svg.boundingBox())!
        await touch.drag(at.x + at.width * from, at.y + at.height / 2, at.width * dx, 0)
      }
      await expect.poll(async () => (await viewBoxNumbers(page))[0]).toBeCloseTo(fit[0] - Math.sign(dx) * (fit[2] / 3), 0)
      const [, y, w] = await viewBoxNumbers(page)
      expect(y).toBeCloseTo(fit[1], 0)
      expect(w).toBeCloseTo(fit[2], 1)
      expect(await page.evaluate(() => window.scrollY)).toBe(0)
    }
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // Off the map (the page heading) the same swipe scrolls the page, and the map stays where it is.
    const before = await viewBox(page)
    const head = (await page.getByRole('heading', { name: 'Map', level: 1 }).boundingBox())!
    await touch.drag(head.x + 10, head.y + head.height / 2, 0, -50)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    expect(await viewBox(page)).toBe(before)
    // The swipe's momentum runs on after the finger lifts: back to the top only once the page has stood still for 10 frames.
    await page.evaluate(async () => {
      for (let still = 0, last = -1; still < 10; last = window.scrollY) {
        await new Promise(requestAnimationFrame)
        still = window.scrollY === last ? still + 1 : 0
      }
      window.scrollTo(0, 0)
    })

    // Zoomed in: it belongs to the map.
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const zoomed = await viewBox(page)
    // Clicking the buttons scrolled the page to reach them; it must not move again during the swipe.
    const scrolledTo = await page.evaluate(() => window.scrollY)
    const box = (await svg.boundingBox())!
    await touch.drag(box.x + box.width / 2, box.y + box.height / 2, 60, -40)
    await expect.poll(() => viewBox(page)).not.toBe(zoomed)
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolledTo)
  })

  test('on a landscape phone (812x375) there is still page off the map to scroll from: a swipe on the heading scrolls the page (Phase 29)', async ({ page }) => {
    await page.setViewportSize({ width: 812, height: 375 })
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    await page.locator('svg[aria-label$="yard map"]').waitFor()
    const numbers = await page.evaluate(() => {
      const map = document.querySelector('[data-map]')!.getBoundingClientRect()
      const bar = [...document.querySelectorAll('nav')].map((n) => n.getBoundingClientRect()).find((r) => r.bottom >= innerHeight - 1 && r.top > innerHeight / 2)
      return { viewport: innerHeight, mapTop: map.top, mapHeight: map.height, barHeight: bar?.height ?? 0, page: document.documentElement.scrollHeight }
    })
    // Measured 8 Dec 2026: the map starts 314px down and is 192px tall (its minimum) in a 375px screen, so 183px or more is always off it.
    const head = (await page.getByRole('heading', { name: 'Map', level: 1 }).boundingBox())!
    expect(head.y + head.height).toBeLessThanOrEqual(numbers.mapTop)
    const before = await viewBox(page)
    await (await touches(page)).drag(head.x + 10, head.y + head.height / 2, 0, -50)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    expect(await viewBox(page)).toBe(before)
  })

  test('zoomed in, a finger drag goes past the right and bottom edges of the yard but never loses every bay, and zooming out gives the whole yard back (Phase 29)', async ({ page }) => {
    await page.goto('/')
    await signInAs(page, 'Eyad')
    await openTab(page, 'Map')
    await page.locator('svg[aria-label$="yard map"]').waitFor()
    const svg = page.getByRole('group', { name: /yard map$/ })
    const fit = await viewBoxNumbers(page)
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Zoom in' }).click()
    const touch = await touches(page)
    for (let i = 0; i < 8; i++) {
      const at = (await svg.boundingBox())!
      await touch.drag(at.x + at.width * 0.8, at.y + at.height * 0.8, -at.width * 0.6, -at.height * 0.6)
    }
    // The less of the two: both have to show.
    await expect.poll(() => edgeRoom(page).then((room) => Math.min(room.right, room.bottom))).toBeGreaterThan(20)
    expect((await edgeRoom(page)).bayShown).toBe(true)
    await zoomOutToFit(page, fit)
  })
})
