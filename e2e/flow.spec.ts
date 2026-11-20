import { expect, test, type Page } from '@playwright/test'

/** The pitch flow on one device: Rosie sends tasks, Eyad starts and finishes one with a flag, the board updates. */

async function signInAs(page: Page, name: string) {
  const switcher = page.getByRole('button', { name: 'Switch person' })
  if (await switcher.isVisible()) await switcher.click()
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

async function sendTask(page: Page, rego: string) {
  await page.getByLabel('Rego').fill(rego)
  await page.getByLabel('Priority').selectOption('high')
  await page.getByRole('button', { name: 'Send to Eyad' }).click()
}

test('office creates a task, Eyad finishes it with a flag, the board shows it', async ({ page }) => {
  await page.goto('/')

  // 1. Rosie sends a task while Eyad is free.
  await signInAs(page, 'Rosie')
  await expect(page).toHaveURL(/\/office$/)
  await expect(page.getByText('Eyad is free')).toBeVisible()
  await sendTask(page, 'gba101')
  await expect(page.getByRole('status')).toHaveText("Sent to Eyad. It's up now.")
  await expectNoSidewaysScroll(page)

  // 2. Eyad starts it.
  await signInAs(page, 'Eyad')
  await expect(page).toHaveURL(/\/groomer$/)
  const now = page.getByRole('article', { name: 'Groom car GBA101' })
  await expect(now).toContainText('Waiting 0 min')
  await page.getByRole('button', { name: 'Start' }).click()
  await expectNoSidewaysScroll(page)

  // The rego's location links to its bay on the yard map.
  await now.getByRole('link', { name: 'Main, fence, bay 1' }).click()
  await expect(page.getByRole('button', { name: 'Main', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'GBA101, fence, bay 1' })).toHaveAttribute('aria-pressed', 'true')

  // 3. Rosie sends another while Eyad is busy: the one-job lock asks first.
  await signInAs(page, 'Rosie')
  await expect(page.getByText('Eyad is on: Groom car GBA101')).toBeVisible()
  await sendTask(page, 'GBB404')
  await expect(page.getByText('Eyad is on a job. Add this to his queue, or sort it yourself?')).toBeVisible()
  await page.getByRole('button', { name: 'Add to queue' }).click()
  await expect(page.getByRole('status')).toHaveText("Sent to Eyad. It's next in his queue.")

  // 4. Eyad finishes the first with a note and a flag; the queued one comes up next.
  await signInAs(page, 'Eyad')
  await page.getByRole('button', { name: 'Finish' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Done. Anything to add? (optional)').fill('Car was in L-2, not L-1')
  await dialog.getByLabel(/Flag a problem/).check()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('article', { name: 'Groom car GBB404' }).getByRole('button', { name: 'Start' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Done today (1)' })).toBeVisible()
  await expectNoSidewaysScroll(page)

  // 5. The office board shows it done and flagged, with the note.
  await signInAs(page, 'Rosie')
  const board = page.getByRole('region', { name: 'Task board' })
  await expect(board.getByRole('heading', { name: 'Done today (1)' })).toBeVisible()
  await expect(board.getByRole('heading', { name: 'Flagged (1)' })).toBeVisible()
  await expect(board.getByText('“Car was in L-2, not L-1”').first()).toBeVisible()
  // GBB404 is queued but Eyad hasn't tapped Start, so he isn't "free".
  await expect(page.getByText('Eyad has 1 job waiting to start')).toBeVisible()
})
