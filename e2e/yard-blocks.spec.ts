import { expect, test, type Page } from '@playwright/test'
import { dragOnMap, mapSettled, openTab, switchPerson, type Point } from './helpers.ts'

/** Phase 37: roads, footpaths, buildings and fences, added in the yard editor and drawn on the Map. */

async function openEditor(page: Page, who = 'Tracy') {
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${who}`) }).click()
  await openTab(page, 'Map')
  await page.getByRole('link', { name: 'Edit layout' }).click()
  await page.getByRole('heading', { name: 'Edit layout' }).waitFor({ state: 'attached' })
}

const add = (page: Page, kind: string) => page.getByRole('button', { name: `Add ${kind}`, exact: true })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' })
const panel = (page: Page) => page.getByRole('region', { name: 'Block controls' })

async function saveLayout(page: Page) {
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. The map is updated for everyone.')).toBeVisible()
}

/** The only block: its place in map units, its middle on screen, and screen px per map unit. */
async function blockOnScreen(page: Page) {
  await mapSettled(page)
  return page.evaluate(() => {
    const hit = document.querySelector('[data-block] .hit')!
    const box = hit.getBoundingClientRect()
    const svg = document.querySelector('[data-map] svg')!
    return {
      x: Number(hit.getAttribute('x')),
      y: Number(hit.getAttribute('y')),
      left: box.left,
      width: box.width,
      middle: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
      px: svg.getBoundingClientRect().width / Number(svg.getAttribute('viewBox')!.split(' ')[2]),
    }
  })
}

const at = (page: Page, p: Point, selector: string) => page.evaluate(([q, s]) => Boolean(document.elementFromPoint(q.x, q.y)?.closest(s)), [p, selector] as const)

test('add a building, move it, stretch it, name it and undo; it saves, reloads and shows on the Map; then remove it', async ({ page, isMobile }) => {
  test.slow()
  await openEditor(page)
  await add(page, 'building').click()
  const block = page.locator('[data-block]')
  await expect(block).toHaveAccessibleName('Building block, 80 by 56')
  await expect(block).toBeFocused()
  await expect(panel(page).getByRole('heading', { name: 'Building' })).toBeVisible()

  // Move: up over the bays too, which never stops it.
  const before = await blockOnScreen(page)
  const by = { x: 40, y: -60 }
  await dragOnMap(page, isMobile, before.middle, { x: before.middle.x + by.x * before.px, y: before.middle.y + by.y * before.px })
  const moved = await blockOnScreen(page)
  expect(Math.abs(moved.x - before.x - by.x)).toBeLessThanOrEqual(4)
  expect(Math.abs(moved.y - before.y - by.y)).toBeLessThanOrEqual(4)

  // Stretch, by the handle on its right edge.
  const grip = (await page.locator('[data-handle="x"]').boundingBox())!
  const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }
  await dragOnMap(page, isMobile, from, { x: from.x + 40 * moved.px, y: from.y }, { grab: 'handle' })
  await expect(block).toHaveAccessibleName(/^Building block, 1(16|20|24) by 56$/)
  await undo(page).click()
  await expect(block).toHaveAccessibleName('Building block, 80 by 56')

  await panel(page).getByLabel('Name').fill('Workshop')
  await panel(page).getByLabel('Width').fill('100')
  await expect(block).toHaveAccessibleName('Workshop, Building block, 100 by 56')
  await saveLayout(page)

  // The Map, after a reload: drawn under the bays, not a control, and nothing to tap.
  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await page.reload()
  const art = page.locator('[data-map] [data-yard-block="building"]')
  await expect(art).toHaveCount(1)
  await expect(art.locator('text')).toHaveText('Workshop')
  expect(await art.evaluate((el) => Boolean(el.closest('[aria-hidden="true"]')) && getComputedStyle(el).pointerEvents === 'none')).toBe(true)
  await expect(page.getByRole('button', { name: /Building block/ })).toHaveCount(0)

  await page.getByRole('link', { name: 'Edit layout' }).click()
  await block.focus()
  await page.keyboard.press('Enter')
  await panel(page).getByRole('button', { name: 'Remove block' }).click()
  await expect(block).toHaveCount(0)
  await undo(page).click()
  await expect(block).toHaveAccessibleName('Workshop, Building block, 100 by 56')
  await block.focus()
  await page.keyboard.press('Enter')
  await panel(page).getByRole('button', { name: 'Remove block' }).click()
  await saveLayout(page)
  await page.getByRole('link', { name: 'Close' }).click()
  await page.locator('[data-map] [data-bay]').first().waitFor()
  await expect(page.locator('[data-yard-block]')).toHaveCount(0)
})

test('by keyboard: arrows move a block, Shift and an arrow stretches it; leaving unsaved asks first', async ({ page }) => {
  await openEditor(page, 'Eyad')
  await add(page, 'road').click()
  const block = page.locator('[data-block]')
  await expect(block).toBeFocused()
  const before = await blockOnScreen(page)
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await blockOnScreen(page)).x).toBe(before.x + 4)
  await page.keyboard.press('Shift+ArrowRight')
  await expect(block).toHaveAccessibleName('Road block, 164 by 32')
  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Leave without saving?' })).toBeVisible()
})

test('a fence is thin but easy to press: 44px either way, its handles clear of it; the palette stays put with big buttons', async ({ page }) => {
  await openEditor(page)
  await add(page, 'fence').click()
  await expect(page.locator('[data-block]')).toBeFocused()
  const fence = await blockOnScreen(page)
  const spot = (dy: number): Point => ({ x: fence.left + fence.width / 5, y: fence.middle.y + dy })
  for (const dy of [-20, 0, 20]) expect(await at(page, spot(dy), '[data-block]'), `${dy}px from the fence`).toBe(true)
  for (const axis of ['x', 'y']) {
    const box = (await page.locator(`[data-handle="${axis}"]`).boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.9)
    expect(await at(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, `[data-handle="${axis}"]`), `the ${axis} handle is on top`).toBe(true)
  }
  for (const kind of ['road', 'footpath', 'building', 'fence', 'section']) {
    const button = add(page, kind)
    await expect(button).toBeInViewport({ ratio: 1 })
    const box = (await button.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})
