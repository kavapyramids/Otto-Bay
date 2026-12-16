import { expect, test, type Page } from '@playwright/test'
import { lane, openAccountMenu, openTab, pickFor, pickPriority, sendJob, switchPerson, unfold } from './helpers.ts'

/** The pitch flow on one device: Rosie sends tasks, Eyad starts and finishes one with a flag, the board updates. */

/** A 1 by 1 pixel PNG, standing in for a photo. */
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  // A groomer lands on My jobs; this spec starts from My jobs.
  if (name === 'Eyad' || name === 'Charlie') await openTab(page, 'My jobs')
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

const sendTask = (page: Page, rego: string, to = 'Eyad') => sendJob(page, rego, to, 'high')

test('office sends a job, edits another, Eyad finishes one with a flag, the board shows it', async ({ page }) => {
  await page.goto('/')

  // 1. Rosie sends a task to Any groomer. Eyad and Charlie are both free to take it.
  await signInAs(page, 'Rosie')
  await expect(page).toHaveURL(/\/office$/)
  await expect(await lane(page, 'Eyad')).toContainText('Free')
  await sendTask(page, 'gba202', 'Any groomer')
  await expect(page.getByRole('status')).toHaveText('Sent to Any groomer. Any groomer can take it.')
  await expectNoSidewaysScroll(page)

  // 2. Eyad takes it: Any-groomer jobs come first in Up next, and High goes above Martin's Medium one.
  await signInAs(page, 'Eyad')
  await expect(page).toHaveURL(/\/groomer$/)
  const now = page.getByRole('article', { name: 'Groom car GBA202' })
  await expect(now).toContainText('Waiting 0 min')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()
  await expectNoSidewaysScroll(page)

  // The card says where the car is (plain text), and the rego plate opens the car's panel, which links to its bay on the yard map (Phase 38).
  await expect(now).toContainText('Moorhouse, middle row 1, bay 2')
  await now.getByRole('button', { name: 'GBA202' }).click()
  await page.getByRole('dialog', { name: /^GBA202/ }).getByRole('link', { name: 'See on Map' }).click()
  await expect(page.getByRole('button', { name: 'Moorhouse', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'GBA202, Red hatch, middle row 1, bay 2' })).toHaveAttribute('aria-pressed', 'true')

  // 3. Rosie sends another while Eyad is busy: the one-job lock asks first.
  await signInAs(page, 'Rosie')
  const eyad = await lane(page, 'Eyad')
  await expect(eyad).toContainText('Busy')
  await expect(eyad).toContainText('GBA202')
  await sendTask(page, 'GBA414')
  await expect(page.getByText("Eyad is on a job. Add this to Eyad's queue, or sort it yourself?")).toBeVisible()
  await page.getByRole('button', { name: 'Add to queue' }).click()
  // Martin's Any-groomer job waits ahead of it in Eyad's Up next.
  await expect(page.getByRole('status')).toHaveText("Sent to Eyad. It's number 2 in Eyad's queue.")

  // 4. Rosie edits that job down to Low: it drops behind Jean's older Low job and shows "Edited".
  const board = page.getByRole('region', { name: 'Jobs on the board' })
  // Tapping the card opens its pop-up; Edit is in there now, not on the card.
  await board.getByRole('article', { name: 'Groom car GBA414' }).getByRole('button', { name: /show details/ }).click()
  await page.getByRole('dialog', { name: 'Groom car' }).getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('form', { name: 'Change this job' })
  await edit.getByLabel('Details').fill('No rush, after lunch')
  await pickPriority(edit, 'low')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('status')).toHaveText("Updated. It's now 3rd in Eyad's queue.")
  const edited = board.getByRole('article', { name: 'Groom car GBA414' })
  await expect(edited).toContainText('Edited')
  await expect(edited).toContainText('No rush, after lunch')
  // Keyboard users land back on the card they were working on, after Save and after Back.
  const opens = edited.getByRole('button', { name: /show details/ })
  await expect(opens).toBeFocused()
  await opens.press('Enter')
  await page.getByRole('dialog', { name: 'Groom car' }).getByRole('button', { name: 'Edit' }).click()
  await edit.getByRole('button', { name: 'Back' }).click()
  await expect(opens).toBeFocused()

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
  await expect(page.getByRole('article', { name: 'Groom car GBC838' }).getByRole('button', { name: "I'm on it" })).toBeVisible()
  await expect(page.locator('summary').filter({ hasText: 'Done today' })).toContainText('3')
  await expectNoSidewaysScroll(page)

  // 6. The office board shows it done and flagged, with the note and who did it.
  await signInAs(page, 'Rosie')
  await unfold(page, 'Done today')
  await unfold(page, 'Needs a look')
  const folds = (title: string) => page.locator('details').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
  await expect(folds('Done today').locator('summary')).toContainText('3')
  await expect(folds('Needs a look').locator('summary')).toContainText('3')
  // Who did it is in the card's pop-up, not on the card.
  await expect(folds('Done today')).not.toContainText('Done by')
  await folds('Done today').getByRole('button', { name: /^Groom car GBA202, show details/ }).click()
  const donePopup = page.getByRole('dialog', { name: 'Groom car' })
  await expect(donePopup.getByRole('definition').filter({ hasText: 'Eyad' })).toBeVisible()
  await expect(donePopup).toContainText('Done by')
  await donePopup.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('“Car was in L-2, not L-1”').first()).toBeVisible()
  // The photo shows on the flagged card; tap it to see it full size.
  await folds('Needs a look').getByRole('button', { name: /^Open photo 1 of 1 for / }).click()
  const photo = page.getByRole('dialog', { name: /^Photo 1 of 1 for / })
  await expect(photo.getByRole('img')).toBeVisible()
  await photo.getByRole('button', { name: 'Close' }).click()
  await expect(photo).toHaveCount(0)
  await expect(await lane(page, 'Eyad')).toContainText('Free')
})

test('Eyad goes on a break; the office sees it; Tracy sees the reports and Rosie does not', async ({ page }) => {
  await page.goto('/')

  await signInAs(page, 'Eyad')
  await openAccountMenu(page)
  await page.getByRole('group', { name: 'Your status' }).getByRole('button', { name: 'On a break' }).click()
  await expect(page.getByRole('button', { name: 'On a break', exact: true })).toHaveAttribute('aria-pressed', 'true')

  await signInAs(page, 'Rosie')
  await expect(await lane(page, 'Eyad')).toContainText('On a break')
  await page.getByRole('button', { name: 'Send a job' }).click()
  await pickFor(page.getByRole('form', { name: 'Send a job' }), 'Eyad')
  await page.getByRole('button', { name: 'Send to Eyad' }).click()
  await expect(page.getByText("Eyad is on a break. Add this to Eyad's queue, or sort it yourself?")).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('link', { name: 'Reports' })).toHaveCount(0)

  await signInAs(page, 'Tracy')
  await page.getByRole('link', { name: 'Reports' }).click()
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible()
  // 7 days is the default range.
  await expect(page.getByRole('button', { name: '7 days', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('region', { name: 'Jobs finished' })).toContainText('42')
  await expect(page.getByRole('region', { name: 'Priority and problems' })).toContainText('Car not where the map says')
  await expectNoSidewaysScroll(page)
})
