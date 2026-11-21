import { expect, test, type Page } from '@playwright/test'
import { openAccountMenu, switchPerson } from './helpers.ts'

/** The pitch flow on one device: Rosie sends tasks, Eyad starts and finishes one with a flag, the board updates. */

/** A 1 by 1 pixel PNG, standing in for a photo. */
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

async function sendTask(page: Page, rego: string, to = 'Eyad') {
  await page.getByLabel('Rego').fill(rego)
  await page.getByLabel('Priority').selectOption('high')
  await page.locator('select[name="for"]').selectOption({ label: to })
  await page.getByRole('button', { name: `Send to ${to}` }).click()
}

test('office sends a job, edits another, Eyad finishes one with a flag, the board shows it', async ({ page }) => {
  await page.goto('/')

  // 1. Rosie sends a task to Any groomer. Eyad and Charlie are both free to take it.
  await signInAs(page, 'Rosie')
  await expect(page).toHaveURL(/\/office$/)
  await expect(page.getByText('Eyad: free')).toBeVisible()
  await sendTask(page, 'gba202', 'Any groomer')
  await expect(page.getByRole('status')).toHaveText('Sent to Any groomer. Any groomer can take it.')
  await expectNoSidewaysScroll(page)

  // 2. Eyad takes it: Any-groomer jobs come first in Up next, and High goes above Martin's Medium one.
  await signInAs(page, 'Eyad')
  await expect(page).toHaveURL(/\/groomer$/)
  const now = page.getByRole('article', { name: 'Groom car GBA202' })
  await expect(now).toContainText('Waiting 0 min')
  await page.getByRole('button', { name: "I'm on it" }).click()
  await expectNoSidewaysScroll(page)

  // The rego's location links to its bay on the yard map.
  await now.getByRole('link', { name: 'Main, middle row 1, bay 2' }).click()
  await expect(page.getByRole('button', { name: 'Main', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'GBA202, middle row 1, bay 2' })).toHaveAttribute('aria-pressed', 'true')

  // 3. Rosie sends another while Eyad is busy: the one-job lock asks first.
  await signInAs(page, 'Rosie')
  await expect(page.getByText('Eyad: on GBA202')).toBeVisible()
  await sendTask(page, 'GBA414')
  await expect(page.getByText("Eyad is on a job. Add this to Eyad's queue, or sort it yourself?")).toBeVisible()
  await page.getByRole('button', { name: 'Add to queue' }).click()
  // Martin's Any-groomer job waits ahead of it in Eyad's Up next.
  await expect(page.getByRole('status')).toHaveText("Sent to Eyad. It's number 2 in Eyad's queue.")

  // 4. Rosie edits that job down to Low: it drops behind Jean's older Low job and shows "Edited".
  const board = page.getByRole('region', { name: 'Task board' })
  await board.getByRole('article', { name: 'Groom car GBA414' }).getByRole('button', { name: 'Edit' }).click()
  const edit = board.getByRole('form', { name: 'Change this job' })
  await edit.getByLabel('Details').fill('No rush, after lunch')
  await edit.getByLabel('Priority').selectOption('low')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('status')).toHaveText("Updated. It's now 3rd in Eyad's queue.")
  const edited = board.getByRole('article', { name: 'Groom car GBA414' })
  await expect(edited).toContainText('Edited')
  await expect(edited).toContainText('No rush, after lunch')
  // Keyboard users land back on the card they were working on, after Save and after Back.
  await expect(edited.getByRole('button', { name: 'Edit' })).toBeFocused()
  await edited.getByRole('button', { name: 'Edit' }).click()
  await edit.getByRole('button', { name: 'Back' }).click()
  await expect(edited.getByRole('button', { name: 'Edit' })).toBeFocused()

  // 5. Eyad finishes the first with a note and a flag; Jean's job comes up next.
  await signInAs(page, 'Eyad')
  await page.getByRole('button', { name: 'Finish' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Done. Anything to add? (optional)').fill('Car was in L-2, not L-1')
  await dialog.getByLabel(/Flag a problem/).check()
  // A photo from the gallery (a tiny PNG); it's shrunk and re-encoded as JPEG in the browser.
  await dialog.getByLabel('Choose from gallery').setInputFiles({ name: 'scratch.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1PX, 'base64') })
  await expect(dialog.getByRole('status')).toHaveText('1 photo added.')
  await expect(dialog.getByText("Photos aren't saved in demo mode.")).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  // Martin's Any-groomer job is now top of Up next, ahead of Jean's own.
  await expect(page.getByRole('article', { name: 'Move to main yard GBC838' }).getByRole('button', { name: "I'm on it" })).toBeVisible()
  await expect(page.locator('summary').filter({ hasText: 'Done today' })).toContainText('3')
  await expectNoSidewaysScroll(page)

  // 6. The office board shows it done and flagged, with the note.
  await signInAs(page, 'Rosie')
  await expect(board.getByRole('heading', { name: 'Done today (3)' })).toBeVisible()
  await expect(board.getByRole('heading', { name: 'Flagged (3)' })).toBeVisible()
  await expect(board.getByText('“Car was in L-2, not L-1”').first()).toBeVisible()
  // The photo shows on the flagged card; tap it to see it full size.
  const flaggedColumn = board.locator('div', { has: page.getByRole('heading', { name: 'Flagged (3)' }) }).last()
  await flaggedColumn.getByRole('button', { name: /^Open photo 1 of 1 for / }).click()
  const photo = page.getByRole('dialog', { name: /^Photo 1 of 1 for / })
  await expect(photo.getByRole('img')).toBeVisible()
  await photo.getByRole('button', { name: 'Close' }).click()
  await expect(photo).toHaveCount(0)
  await expect(page.getByText('Eyad: free')).toBeVisible()
})

test('Eyad goes on a break; the office sees it; Tracy sees the reports and Rosie does not', async ({ page }) => {
  await page.goto('/')

  await signInAs(page, 'Eyad')
  await openAccountMenu(page)
  await page.getByRole('group', { name: 'Your status' }).getByRole('button', { name: 'On break' }).click()
  await expect(page.getByRole('button', { name: 'On break', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await signInAs(page, 'Rosie')
  await expect(page.getByText('Eyad: on a break', { exact: true })).toBeVisible()
  await page.locator('select[name="for"]').selectOption('Eyad')
  await page.getByRole('button', { name: 'Send to Eyad' }).click()
  await expect(page.getByText("Eyad is on a break. Add this to Eyad's queue, or sort it yourself?")).toBeVisible()
  await expect(page.getByRole('link', { name: 'Reports' })).toHaveCount(0)

  await signInAs(page, 'Tracy')
  await page.getByRole('link', { name: 'Reports' }).click()
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible()
  await page.getByRole('button', { name: 'Last 7 days' }).click()
  await expect(page.getByRole('region', { name: 'Headline numbers' })).toContainText('42')
  await expect(page.getByRole('region', { name: 'Flags' })).toContainText('Car not where the map says')
  await expectNoSidewaysScroll(page)
})
