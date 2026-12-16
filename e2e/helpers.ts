import { expect, type Locator, type Page } from '@playwright/test'

/** A bay's pop-up holds the rest of the page still, so a person closes it (Escape) before going anywhere else. */
export async function closePopup(page: Page) {
  if (!(await page.locator('dialog[open]').count())) return
  await page.keyboard.press('Escape')
  // The page puts focus back on the bay as it closes: wait for that, or it steals focus from whatever is typed into next.
  await page.locator('dialog').waitFor({ state: 'detached' })
}

/** Opens the header's name menu. */
export async function openAccountMenu(page: Page) {
  await closePopup(page)
  const button = page.locator('#account-button')
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
}

/** Types into Find a rego. On a phone the box is behind the search icon, so open that first. */
export async function findRego(page: Page, text: string) {
  await closePopup(page)
  const icon = page.getByRole('button', { name: 'Search', exact: true })
  if ((await icon.isVisible()) && (await icon.getAttribute('aria-expanded')) !== 'true') await icon.click()
  await page.getByRole('searchbox', { name: 'Search the yards' }).fill(text)
}

/** Goes to a tab by its name (Office, Map, Reports, Staff, My jobs). */
export async function openTab(page: Page, name: string) {
  const link = page.getByRole('navigation', { name: 'Dashboards' }).getByRole('link', { name })
  await link.click()
  // The tab is the current one only once its page has drawn. On a busy machine the Map takes longer than expect's 5 s, so wait as long as the test has.
  await link.and(page.locator('[aria-current="page"]')).waitFor()
}

/**
 * Opens a folded section of the Office page by its title (Done today, Needs a look, Recent activity, or a groomer's
 * column on a phone). Does nothing when there is no such fold (a column on a laptop) or it is already open.
 */
export async function unfold(page: Page, title: string) {
  // Folds only exist once the Office page has drawn, so wait for it before deciding there is nothing to open.
  await page.getByRole('heading', { name: 'Office', level: 1 }).waitFor()
  const fold = page.locator('details').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).first()
  if ((await fold.count()) === 0) return
  if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator('summary').first().click()
}

/** A groomer's column on the Office page (or Any groomer), opened first when it is folded on a phone. */
export async function lane(page: Page, name: string) {
  await unfold(page, name)
  return page.getByRole('region', { name, exact: true })
}

/** Picks who a job is for in the panel's For list (a groomer's name, or Any groomer). */
export function pickFor(form: Locator, who: string) {
  return form.getByRole('radio', { name: new RegExp(`^${who}`) }).check()
}

/** Taps a priority button in the panel (low, medium or high). */
export function pickPriority(form: Locator, priority: string) {
  return form.getByRole('group', { name: 'Priority' }).getByRole('button', { name: new RegExp(`^${priority}$`, 'i') }).click()
}

/** Opens the Send a job panel, fills it in and sends. Rego and the For picker are the parts that vary. */
export async function sendJob(page: Page, rego: string, to: string, priority = 'low') {
  await page.getByRole('button', { name: 'Send a job' }).click()
  const form = page.getByRole('form', { name: 'Send a job' })
  await form.getByLabel('Car', { exact: true }).fill(rego)
  await pickPriority(form, priority)
  await pickFor(form, to)
  await form.getByRole('button', { name: `Send to ${to}` }).click()
}

/** From the Office page to History, the way a person does it: the All history link under Recent activity. */
export async function openHistory(page: Page) {
  await unfold(page, 'Recent activity')
  await page.getByRole('link', { name: 'All history' }).click()
}

/** Signs out through the name menu (does nothing on the sign-in screen, where nobody is signed in). */
export async function switchPerson(page: Page) {
  // Wait for whichever it is, the name button or the names to pick from: asked before the page has drawn, the button is never there.
  const account = page.locator('#account-button')
  await account.or(page.getByRole('heading', { name: "Who's using Ottobay?" })).first().waitFor()
  if (!(await account.isVisible())) return
  await openAccountMenu(page)
  // The name menu's own button: Profile has a Switch person button of its own.
  await page.locator('#account-menu').getByRole('button', { name: 'Switch person' }).click()
}

export type Point = { x: number; y: number }

/** Waits until the map is drawn to the shape of its box: a phone's sheet opening resizes the box, and the drawing follows a moment later. */
export async function mapSettled(page: Page) {
  await page.waitForFunction(() => {
    const svg = document.querySelector('[data-map] svg')
    if (!svg) return false
    const box = svg.getBoundingClientRect()
    const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number)
    return Math.abs(w / h / (box.width / box.height) - 1) < 0.005
  })
}

/**
 * Drags on the map from one point to another: a mouse, or with `touch` a finger (real touches through the DevTools protocol).
 * `grab` is what the pointer goes down on:
 * - 'hold': something a resting finger lifts. The finger rests until the map says it is held (`data-held`), never for a fixed time;
 * - 'rest': the same, but a mouse has to rest on it too (a car on the Map; a mouse lifts a section as it moves);
 * - 'handle': a size handle, which is held as soon as it moves;
 * - 'pan': nothing that lifts (the ground, or a swipe too quick to lift).
 * The waits last as long as the test has (give a drag test `test.slow()`). `mid` runs before the pointer lifts. Returns once nothing is held; a pan is drawn a frame later, so poll for where it ends up.
 */
export async function dragOnMap(
  page: Page,
  touch: boolean,
  from: Point,
  to: Point,
  { grab = 'hold', steps = 12, mid }: { grab?: 'hold' | 'rest' | 'handle' | 'pan'; steps?: number; mid?: () => Promise<void> } = {},
) {
  const held = page.locator('[data-held]')
  const cdp = touch ? await page.context().newCDPSession(page) : null
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: Point) => cdp!.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1 }] : [] })
  if (touch) await finger('touchStart', from)
  else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
  }
  if (grab === 'rest' || (touch && grab === 'hold')) await held.waitFor()
  for (let i = 1; i <= steps; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }
    if (touch) await finger('touchMove', p)
    else await page.mouse.move(p.x, p.y)
  }
  if (grab === 'pan') await expect(held).toHaveCount(0)
  else await held.waitFor()
  await mid?.()
  if (touch) await finger('touchEnd')
  else await page.mouse.up()
  await held.waitFor({ state: 'detached' })
  await cdp?.detach()
}

const YARD = 'Pacific/Auckland'
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: YARD, year: 'numeric', month: '2-digit', day: '2-digit' })
const yardDay = (t: number) => dayFmt.format(new Date(t))

/** The yard date n days after the yard's today (via noon UTC, so no daylight-saving slip). */
export function yardDayAhead(n: number): string {
  const d = new Date(`${yardDay(Date.now())}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** An instant a few minutes after yard midnight at the start of `day`. */
export function justAfterYardMidnight(day: string): number {
  let t = Date.parse(`${day}T00:00:00Z`) - 14 * 3_600_000
  while (yardDay(t) < day) t += 600_000
  return t + 300_000
}

/**
 * Opens one of the Profile pages (Profile, Settings, Feedback, About) from the name menu: Profile first, then the left-hand
 * nav on a laptop or the list of pages on a phone.
 */
export async function openProfilePage(page: Page, name: string) {
  await openAccountMenu(page)
  await page.locator('#account-menu').getByRole('link', { name: 'Profile' }).click()
  await page.getByRole('navigation', { name: 'Profile' }).getByRole('link', { name: new RegExp(`^${name}`) }).click()
}

/** Phase 38: a car's Edit details starts folded, on the Map too. Opens it if it is shut (a second call leaves it open). */
export async function openEditDetails(scope: Page | Locator) {
  const details = scope.locator('details').filter({ has: scope.getByRole('heading', { name: 'Edit details' }) })
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await details.locator('summary').first().click()
}
