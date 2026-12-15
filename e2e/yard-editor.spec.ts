import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 6, task 1: Tracy and RJ change a yard's layout. Phase 12: the groomers can too. Phase 28: sales too and cars too (every role adds and moves cars). */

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
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' })

type Point = { x: number; y: number }

/** The middle of an element on screen. */
async function middleOf(page: Page, selector: string): Promise<Point> {
  const box = (await page.locator(selector).first().boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Screen pixels per map unit right now (the lot's viewBox to its size on screen). */
const pxPerUnit = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector('svg[aria-label^="Preview of"]')!
    return svg.getBoundingClientRect().width / Number(svg.getAttribute('viewBox')!.split(' ')[2])
  })

/** Where a section's outline is, in map units. */
const outlineAt = (page: Page, id: string) =>
  page.evaluate((sid) => {
    const r = document.querySelector(`[data-section="${sid}"] .section-hit`)!
    return { x: Number(r.getAttribute('x')), y: Number(r.getAttribute('y')) }
  }, id)

/**
 * Drags from one point to another: a mouse on a desktop; on a phone a finger (touch events through the DevTools protocol), which first
 * rests `holdMs` (the editor lifts a section after 400 ms) and then moves in small steps. `mid` runs before the drop.
 */
async function drag(page: Page, touch: boolean, from: Point, to: Point, { holdMs = 600, steps = 12, mid }: { holdMs?: number; steps?: number; mid?: () => Promise<void> } = {}) {
  const at = (i: number) => ({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
  if (!touch) {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) await page.mouse.move(at(i).x, at(i).y)
    await mid?.()
    await page.mouse.up()
    return
  }
  const cdp = await page.context().newCDPSession(page)
  const touchAt = (p: Point) => [{ x: p.x, y: p.y, id: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchAt(from) })
  if (holdMs) await page.waitForTimeout(holdMs)
  for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchAt(at(i)) })
  await mid?.()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

const M = 'moorhouse-M'
const R = 'moorhouse-R'

/** The lot's viewBox, in map units. */
const viewBox = (page: Page) =>
  page.evaluate(() => {
    const [x, y, w, h] = document.querySelector('svg[aria-label^="Preview of"]')!.getAttribute('viewBox')!.split(' ').map(Number)
    return { x, y, w, h }
  })

/** A point on the empty lot (no section, bay, handle or button under it), low down and near the middle first. */
const emptySpot = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-map]')!.getBoundingClientRect()
    for (let fy = 0.8; fy > 0.1; fy -= 0.05)
      for (const fx of [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.2]) {
        const x = box.left + box.width * fx
        const y = box.top + box.height * fy
        const el = document.elementFromPoint(x, y)
        if (el?.closest('[data-map]') && !el.closest('[data-section], [data-bay], [data-handle], button')) return { x, y }
      }
    throw new Error('no empty spot on the lot')
  })

/** A tap (a phone) or a click (a mouse). */
const tap = (page: Page, touch: boolean, p: Point) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y))

test('the editor is a page of just editing: no tab bar, a slim top bar, the lot fills the rest', async ({ page }) => {
  await openEditor(page, 'Tracy')
  await expect(page.getByRole('navigation', { name: 'Dashboards' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Close' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()
  await expect(page.getByText(/Tap a section on the map to edit it/)).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('select a section, add a row with Shift and an arrow, see the lot change; Undo; a refused move; Save persists', async ({ page }) => {
  await openEditor(page, 'Tracy')
  const before = await bays(page).count()
  await pickSection(page, /^Middle rows section/)
  await expect(page.getByRole('button', { name: 'More rows' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Move left one bay' })).toHaveCount(0)
  await page.keyboard.press('Shift+ArrowDown')
  await expect(page.getByText('3 rows of 4 bays', { exact: true })).toBeVisible()
  expect(await bays(page).count()).toBeGreaterThan(before)

  await undo(page).click()
  await expect(page.getByText('2 rows of 4 bays', { exact: true })).toBeVisible()
  await expect(bays(page)).toHaveCount(before)

  // The fence is one bay to the left: moving onto it is refused and changes nothing.
  await page.getByRole('button', { name: /^Middle rows section/ }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByText('Left fence is in the way.')).toBeVisible()
  await expect(undo(page)).toBeDisabled()

  await page.keyboard.press('Shift+ArrowDown')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. The map is updated for everyone.')).toBeVisible()

  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await page.getByRole('link', { name: 'Edit layout' }).click()
  await pickSection(page, /^Middle rows section/)
  await expect(page.getByText('3 rows of 4 bays', { exact: true })).toBeVisible()
})

test('leaving with unsaved changes asks first', async ({ page }) => {
  await openEditor(page, 'RJ')
  await pickSection(page, /^Middle rows section/)
  await page.keyboard.press('Shift+ArrowRight')
  await expect(page.getByText('2 rows of 5 bays', { exact: true })).toBeVisible()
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
  await page.keyboard.press('Shift+ArrowUp')
  await expect(page.getByText('2 rows of 3 bays', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open GBA525' })).toBeVisible()
})

test.describe('dragging sections (Phase 28)', () => {
  test('a mouse drag (or a finger held, then dragged) moves a section by whole bays, even zoomed in; one drag is one Undo', async ({ page, isMobile }) => {
    await openEditor(page, 'Tracy')
    // Zoomed in, so the pointer has to go through the zoomed view to land on whole bays.
    await page.getByRole('button', { name: 'Zoom in' }).click()
    const start = await outlineAt(page, M)
    const k = await pxPerUnit(page)
    const from = await middleOf(page, '[data-bay="M1-1"]')
    await drag(page, isMobile, from, { x: from.x, y: from.y + (2 * 28 + 4) * k })
    await expect.poll(() => outlineAt(page, M)).toEqual({ x: start.x, y: start.y + 56 })
    await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled()
    await undo(page).click()
    await expect.poll(() => outlineAt(page, M)).toEqual(start)
    await expect(undo(page)).toBeDisabled()
  })

  test('a drop on another section is refused: it goes back and the notice says why', async ({ page, isMobile }) => {
    await openEditor(page, 'Tracy')
    const start = await outlineAt(page, M)
    const k = await pxPerUnit(page)
    const from = await middleOf(page, '[data-bay="M1-1"]')
    await drag(page, isMobile, from, { x: from.x - 2 * 28 * k, y: from.y }, {
      mid: async () => {
        await expect(page.locator('[data-readout]')).toHaveText('Left fence is in the way.')
        await expect(page.locator(`[data-section="${M}"] [data-refused]`)).toHaveCount(1)
      },
    })
    await expect(page.getByText('Left fence is in the way.')).toBeVisible()
    expect(await outlineAt(page, M)).toEqual(start)
    await expect(undo(page)).toBeDisabled()
  })

  test('a quick swipe on a section does not move it (on a phone it scrolls or pans as before)', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch only')
    await openEditor(page, 'Tracy')
    const start = await outlineAt(page, M)
    const from = await middleOf(page, '[data-bay="M1-1"]')
    await drag(page, true, from, { x: from.x + 90, y: from.y + 40 }, { holdMs: 0, steps: 6 })
    await page.waitForTimeout(500)
    expect(await outlineAt(page, M)).toEqual(start)
    await expect(undo(page)).toBeDisabled()
  })

  test('dragging the empty lot pans it even at Fit; Whole yard brings it back', async ({ page, isMobile }) => {
    await openEditor(page, 'Tracy')
    const fit = await viewBox(page)
    const whole = page.getByRole('button', { name: 'Show the whole yard' })
    await expect(whole).toBeDisabled()
    const from = await emptySpot(page)
    await drag(page, isMobile, from, { x: from.x - 100, y: from.y - 60 }, { holdMs: 0, steps: 8 })
    await expect.poll(async () => (await viewBox(page)).x).toBeGreaterThan(fit.x)
    expect((await viewBox(page)).y).toBeGreaterThan(fit.y)
    expect((await viewBox(page)).w).toBeCloseTo(fit.w)
    await expect(undo(page)).toBeDisabled()
    await whole.click()
    await expect.poll(() => viewBox(page)).toEqual(fit)
  })

  test('a tap on the empty lot puts the section down; a pan does not; the name chip picks its section', async ({ page, isMobile }) => {
    await openEditor(page, 'Tracy')
    const section = page.locator(`[data-section="${M}"]`)
    // The name chip was not hit-tested when not selected (fill none): a press on it fell through to the ground.
    const chip = await middleOf(page, `[data-section="${R}"] .section-chip`)
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-section]')?.getAttribute('data-section'), chip)).toBe(R)
    await pickSection(page, /^Middle rows section/)
    await expect(section).toHaveAttribute('aria-pressed', 'true')
    const from = await emptySpot(page)
    await drag(page, isMobile, from, { x: from.x - 80, y: from.y }, { holdMs: 0, steps: 8 })
    await expect(section).toHaveAttribute('aria-pressed', 'true')
    // Chromium swallows a tap while a touch drag's momentum is still running (map-zoom.spec.ts says the same), so let it stop.
    if (isMobile) await page.waitForTimeout(500)
    await tap(page, isMobile, await emptySpot(page))
    await expect(section).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByText(/Tap a section on the map to edit it/)).toBeVisible()
  })

  test('a section dragged into the spare room past the yard edge drops there, and the view does not jump', async ({ page, isMobile }) => {
    await openEditor(page, 'Tracy')
    const edge = await page.evaluate(() =>
      Math.max(...[...document.querySelectorAll('[data-section] .section-hit')].map((r) => Number(r.getAttribute('x')) + Number(r.getAttribute('width')))),
    )
    // Pan left first, so there is room on screen to the right of the yard.
    const spot = await emptySpot(page)
    await drag(page, isMobile, spot, { x: spot.x - 120, y: spot.y }, { holdMs: 0, steps: 8 })
    const start = await outlineAt(page, R)
    const k = await pxPerUnit(page)
    const from = await middleOf(page, '[data-bay="R1-1"]')
    let during = { x: 0, y: 0, w: 0, h: 0 }
    await drag(page, isMobile, from, { x: from.x + (3 * 28 + 4) * k, y: from.y }, { mid: async () => void (during = await viewBox(page)) })
    await expect.poll(() => outlineAt(page, R)).toEqual({ x: start.x + 84, y: start.y })
    expect(await page.evaluate((id) => {
      const r = document.querySelector(`[data-section="${id}"] .section-hit`)!
      return Number(r.getAttribute('x')) + Number(r.getAttribute('width'))
    }, R)).toBeGreaterThan(edge)
    // Same corner and scale, so nothing moved under the finger (on a phone the sheet opens on the drop, so the box gets shorter).
    const after = await viewBox(page)
    expect({ x: after.x, y: after.y, w: after.w }).toEqual({ x: during.x, y: during.y, w: during.w })
    await expect(undo(page)).toBeEnabled()
  })

  test('holding a section at the edge of the map pans the view, carrying it past what was first on screen', async ({ page, isMobile }) => {
    await openEditor(page, 'Tracy')
    const first = await viewBox(page)
    const box = (await page.locator('[data-map]').boundingBox())!
    const from = await middleOf(page, '[data-bay="R1-1"]')
    await drag(page, isMobile, from, { x: box.x + box.width - 4, y: from.y }, {
      mid: () => expect.poll(async () => (await viewBox(page)).x, { timeout: 5000 }).toBeGreaterThan(first.x + first.w * 0.9),
    })
    await expect.poll(async () => (await outlineAt(page, R)).x).toBeGreaterThan(first.x + first.w)
    await expect(undo(page)).toBeEnabled()
  })

  test('the handle on the end of the rows adds a whole bay to each row, says the size while dragging, and is one Undo', async ({ page, isMobile }) => {
    await openEditor(page, 'Tracy')
    await pickSection(page, /^Middle rows section/)
    await expect(page.locator(`[data-handle="y"][data-for="${M}"]`)).toBeAttached()
    const k = await pxPerUnit(page)
    const from = await middleOf(page, `[data-handle="x"][data-for="${M}"]`)
    // Nothing else (a zoom button, a notice) sits on the handle.
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-handle]')?.getAttribute('data-handle'), from)).toBe('x')
    await drag(page, isMobile, from, { x: from.x + 32 * k, y: from.y }, {
      holdMs: 0,
      mid: async () => {
        await expect(page.locator('[data-readout]')).toHaveText('2 rows of 5 bays')
      },
    })
    await expect(page.getByText('2 rows of 5 bays', { exact: true })).toBeVisible()
    await undo(page).click()
    await expect(page.getByText('2 rows of 4 bays', { exact: true })).toBeVisible()
    await expect(undo(page)).toBeDisabled()
  })
})

test('the bottom handle adds a whole row (mouse or finger)', async ({ page, isMobile }) => {
  await openEditor(page, 'Tracy')
  await pickSection(page, /^Middle rows section/)
  const k = await pxPerUnit(page)
  const from = await middleOf(page, `[data-handle="y"][data-for="${M}"]`)
  await drag(page, isMobile, from, { x: from.x, y: from.y + 75 * k }, { holdMs: 0, mid: () => expect(page.locator('[data-readout]')).toHaveText('3 rows of 4 bays') })
  await expect(page.getByText('3 rows of 4 bays', { exact: true })).toBeVisible()
})

test('at Fit nothing covers either size handle of the lowest section (not the zoom buttons, not Add section)', async ({ page }) => {
  await openEditor(page, 'Tracy')
  // The section whose outline reaches lowest down the lot.
  const lowest = await page.evaluate(() => {
    const ends = [...document.querySelectorAll('[data-section]')].map((g) => {
      const r = g.querySelector('.section-hit')!
      return { id: g.getAttribute('data-section')!, end: Number(r.getAttribute('y')) + Number(r.getAttribute('height')) }
    })
    return ends.sort((a, b) => b.end - a.end)[0].id
  })
  await page.locator(`[data-section="${lowest}"]`).focus()
  await page.keyboard.press('Enter')
  // Phase 30: on a phone Add section is in the empty sheet, so with a section picked only the zoom buttons are over the lot.
  const controls = [page.getByRole('group', { name: 'Zoom the map' })]
  if (await page.getByRole('button', { name: 'Add section' }).count()) controls.push(page.getByRole('button', { name: 'Add section' }))
  for (const axis of ['x', 'y']) {
    const handle = page.locator(`[data-handle="${axis}"][data-for="${lowest}"]`)
    await expect(handle).toBeAttached()
    const box = (await handle.boundingBox())!
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    // What a touch on the middle of the handle would land on.
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-handle]')?.getAttribute('data-handle') ?? null, centre), `handle ${axis} is covered`).toBe(axis)
    // And the handle's whole 44 px box clears both buttons.
    for (const control of controls) {
      const c = (await control.boundingBox())!
      const apart = box.x + box.width <= c.x || c.x + c.width <= box.x || box.y + box.height <= c.y || c.y + c.height <= box.y
      expect(apart, `handle ${axis} overlaps a button`).toBe(true)
    }
  }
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

test('name a bay (with a macron vowel), save, and see the name on the Map; the zoom buttons are in the editor', async ({ page }) => {
  await openEditor(page, 'Tracy')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show the whole yard' })).toBeVisible()
  await pickSection(page, /^Middle rows section/)
  await lot(page).getByRole('button', { name: /^Empty, middle row 2, bay 1/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByLabel('Bay name').fill('Wāhi')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved. The map is updated for everyone.')).toBeVisible()
  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: 'Empty, Wāhi (M2-1)' })).toBeVisible()
})

test('sales can add a car and open the layout editor; Eyad can lay out a yard', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await openTab(page, 'Map')
  await expect(page.getByRole('heading', { name: 'Yards' })).toBeVisible()
  await expect(page.getByText('Tap a bay to add, move or remove a car.')).toBeVisible()
  // A free bay opens the add-a-car form for sales, as for everyone.
  await page.getByRole('group', { name: 'Moorhouse yard map' }).getByRole('button', { name: /^Empty, / }).first().click()
  const popup = page.getByRole('dialog')
  await expect(popup.getByRole('heading', { name: /^Add a car/ })).toBeVisible()
  await popup.getByLabel('Rego').fill('GBZ777')
  await popup.getByLabel('Make and model').fill('Mazda 3')
  await popup.getByRole('radio', { name: 'Used' }).click()
  await popup.getByRole('combobox', { name: 'Colour' }).fill('White')
  await popup.getByRole('option', { name: 'White', exact: true }).click()
  await popup.getByRole('button', { name: 'Add car' }).click()
  await popup.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: /^GBZ777, / })).toBeVisible()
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

test('on a phone a picked bay shows its whole row (label on one line, name box, Remove bay) inside the screen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only')
  await openEditor(page, 'Tracy')
  await page.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }).focus()
  await page.keyboard.press('Enter')
  const box = page.getByLabel('Bay name')
  await expect(box).toBeVisible()
  const view = page.viewportSize()!
  for (const el of [box, page.getByRole('button', { name: 'Remove bay' }), page.getByText('M2-1', { exact: true })]) {
    const b = (await el.boundingBox())!
    expect(b.y).toBeGreaterThanOrEqual(0)
    expect(b.y + b.height).toBeLessThanOrEqual(view.height)
    expect(b.x + b.width).toBeLessThanOrEqual(view.width)
  }
  // "Bay M2-1" stays on one line.
  const label = page.getByText('M2-1', { exact: true }).locator('xpath=..')
  const tops = await label.evaluate((e) => {
    const range = document.createRange()
    range.selectNodeContents(e)
    return [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))
  })
  expect(Math.max(...tops) - Math.min(...tops), 'the label wraps').toBeLessThanOrEqual(2)
  await expectNoSidewaysScroll(page)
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
    // The picked section's size handles too.
    const handles = await page.locator('[data-handle]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((b) => Math.min(b.width, b.height)))
    expect(handles).toHaveLength(2)
    for (const side of handles) expect(side).toBeGreaterThanOrEqual(43.5)
  })
})
