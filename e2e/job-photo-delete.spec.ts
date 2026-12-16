import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson, unfold } from './helpers.ts'

/** A manager deletes a job photo from the enlarged view, in demo mode; a groomer and sales have no delete control. */

/** A 1 by 1 pixel PNG, standing in for a photo; it is shrunk and re-encoded as JPEG in the browser. */
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

/** Opens Done today: on the Office page through unfold, on a groomer's My jobs page by its own summary. */
async function openDone(page: Page, groomer: boolean) {
  if (!groomer) return unfold(page, 'Done today')
  const fold = doneToday(page)
  if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator('summary').click()
}

const doneToday = (page: Page) => page.locator('details').filter({ has: page.getByRole('heading', { name: 'Done today', exact: true }) })

test('Tracy deletes a job photo and it is gone; Charlie and Rosie have no delete control', async ({ page }) => {
  await page.goto('/')

  // Charlie finishes his job with a photo.
  await signInAs(page, 'Charlie')
  await openTab(page, 'My jobs')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  const finish = page.getByRole('dialog')
  await finish.getByLabel('Choose from gallery').setInputFiles({ name: 'scratch.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1PX, 'base64') })
  await expect(finish.getByRole('status')).toHaveText('1 photo added.')
  await finish.getByRole('button', { name: 'Done' }).click()

  // A groomer and sales can look at the photo but not delete it.
  for (const name of ['Charlie', 'Rosie']) {
    await signInAs(page, name)
    if (name === 'Charlie') await openTab(page, 'My jobs')
    await openDone(page, name === 'Charlie')
    await doneToday(page).getByRole('button', { name: /^Open photo 1 of 1 for / }).click()
    const photo = page.getByRole('dialog', { name: /^Photo 1 of 1 for / })
    await expect(photo.getByRole('img')).toBeVisible()
    await expect(photo.getByRole('button', { name: /delete/i })).toHaveCount(0)
    await photo.getByRole('button', { name: 'Close' }).click()
  }

  // Tracy (a manager) asks first, backs out once, then deletes.
  await signInAs(page, 'Tracy')
  await unfold(page, 'Done today')
  await doneToday(page).getByRole('button', { name: /^Open photo 1 of 1 for / }).click()
  const photo = page.getByRole('dialog', { name: /^Photo 1 of 1 for / })
  await photo.getByRole('button', { name: 'Delete photo' }).click()
  await expect(photo.getByText('Delete this photo?')).toBeVisible()
  await expect(photo.getByRole('button', { name: 'Keep it' })).toBeFocused()
  await photo.getByRole('button', { name: 'Keep it' }).click()
  await expect(photo.getByRole('button', { name: 'Delete photo' })).toBeFocused()
  await photo.getByRole('button', { name: 'Delete photo' }).click()
  await photo.getByRole('group', { name: 'Delete this photo?' }).getByRole('button', { name: 'Delete photo' }).click()

  // The view closes, the thumbnail is gone without a reload, and the person is told.
  await expect(photo).toHaveCount(0)
  await expect(doneToday(page).getByRole('button', { name: /^Open photo/ })).toHaveCount(0)
  await expect(doneToday(page).getByRole('status').filter({ hasText: 'Photo deleted.' })).toBeVisible()

  // Everyone else sees it gone too.
  await signInAs(page, 'Charlie')
  await openTab(page, 'My jobs')
  await openDone(page, true)
  await expect(doneToday(page).getByRole('button', { name: /^Open photo/ })).toHaveCount(0)
})
