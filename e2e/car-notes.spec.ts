import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 16: a car's Notes (Damage notes until Phase 30) with photos, in demo mode. */

/** A 1 by 1 pixel PNG, standing in for a photo; it is shrunk and re-encoded as JPEG in the browser. */
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(fits, 'page scrolls sideways').toBe(true)
}

/** Opens a car's panel on the Map and returns its Notes section. */
async function openCar(page: Page, rego: string) {
  await openTab(page, 'Map')
  await page.getByRole('button', { name: new RegExp(`^${rego}`) }).first().click()
  const notes = page.getByRole('region', { name: 'Notes and photos', exact: true })
  await expect(notes).toBeVisible()
  return notes
}

async function addNote(notes: ReturnType<Page['getByRole']>, text: string, photo = false) {
  await notes.getByRole('button', { name: 'Add a note' }).click()
  const form = notes.getByRole('form', { name: /^Add a note to / })
  await form.getByLabel('Note', { exact: true }).fill(text)
  if (photo) {
    await form.getByLabel('Choose from gallery').setInputFiles({ name: 'dent.png', mimeType: 'image/png', buffer: Buffer.from(PNG_1PX, 'base64') })
    await expect(form.getByRole('status')).toHaveText('1 photo added.')
    await expect(form.getByText("Photos aren't saved in demo mode.")).toBeVisible()
  }
  return form
}

test('a groomer and a sales person add notes, a manager deletes one, a groomer cannot', async ({ page }) => {
  await page.goto('/')

  // 1. Eyad (groomer) adds a note with a photo to a car on the Map.
  await signInAs(page, 'Eyad')
  const mine = await openCar(page, 'GBA101')
  // Phase 38: the list also holds the sample jobs' notes, so what matters is that no car note is there yet.
  await expect(mine.getByRole('listitem').filter({ hasText: 'Car note' })).toHaveCount(0)
  const form = await addNote(mine, 'Dent on rear door', true)
  await expectNoSidewaysScroll(page)
  await form.getByRole('button', { name: 'Save note' }).click()
  await expect(mine.getByRole('status').first()).toHaveText('Note saved with 1 photo.')
  await expect(mine.getByText('Dent on rear door')).toBeVisible()
  await expect(mine.getByText(/^Eyad, /).first()).toBeVisible()
  await expect(mine.getByRole('button', { name: /^Open photo 1 of 1 for note on GBA101/i })).toBeVisible()
  // A groomer has no Delete.
  await expect(mine.getByRole('button', { name: /^Delete/ })).toHaveCount(0)
  await expectNoSidewaysScroll(page)

  // 2. The note is in the car's history too.
  await page.getByRole('link', { name: 'History', exact: true }).click()
  const inHistory = page.getByRole('region', { name: 'Notes and photos', exact: true })
  await expect(inHistory.getByText('Dent on rear door')).toBeVisible()
  await expect(inHistory.getByRole('button', { name: /^Delete/ })).toHaveCount(0)
  await expectNoSidewaysScroll(page)

  // 3. Rosie (sales) can add one too, and sees Eyad's.
  await signInAs(page, 'Rosie')
  const rosies = await openCar(page, 'GBA101')
  await expect(rosies.getByText('Dent on rear door')).toBeVisible()
  const rosieForm = await addNote(rosies, 'Scratch on bonnet')
  await rosieForm.getByRole('button', { name: 'Save note' }).click()
  await expect(rosies.getByText('Scratch on bonnet')).toBeVisible()
  await expect(rosies.getByRole('button', { name: /^Delete/ })).toHaveCount(0)

  // 4. Tracy (manager) deletes Eyad's note after the confirmation. Keep it changes nothing.
  await signInAs(page, 'Tracy')
  const tracys = await openCar(page, 'GBA101')
  await tracys.getByRole('button', { name: 'Delete note: Dent on rear door' }).click()
  await tracys.getByRole('button', { name: 'Keep it' }).click()
  await expect(tracys.getByText('Dent on rear door')).toBeVisible()
  await tracys.getByRole('button', { name: 'Delete note: Dent on rear door' }).click()
  await expect(tracys.getByText('Delete this note and its photos?')).toBeVisible()
  await tracys.getByRole('button', { name: 'Delete note', exact: true }).click()
  await expect(tracys.getByText('Dent on rear door')).toHaveCount(0)
  await expect(tracys.getByText('Scratch on bonnet')).toBeVisible()

  // 5. It is gone from the car's history as well.
  await page.getByRole('link', { name: 'History', exact: true }).click()
  const afterDelete = page.getByRole('region', { name: 'Notes and photos', exact: true })
  await expect(afterDelete.getByText('Scratch on bonnet')).toBeVisible()
  await expect(afterDelete.getByText('Dent on rear door')).toHaveCount(0)
  await expectNoSidewaysScroll(page)
})

test("anyone adds photos to someone else's note later, up to 3 in total, and the note says who added them", async ({ page }) => {
  await page.goto('/')
  const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: Buffer.from(PNG_1PX, 'base64') })

  // Eyad writes a note with one photo.
  await signInAs(page, 'Eyad')
  const mine = await openCar(page, 'GBA101')
  const form = await addNote(mine, 'Dent on rear door', true)
  await form.getByRole('button', { name: 'Save note' }).click()
  await expect(mine.getByText('Photos by Eyad')).toBeVisible()

  // Rosie (sales) adds two more to it later: the note is full and says so.
  await signInAs(page, 'Rosie')
  const rosies = await openCar(page, 'GBA101')
  await rosies.getByLabel('Add photo to note: Dent on rear door').setInputFiles([photo('a.png'), photo('b.png')])
  await expect(rosies.getByRole('status').first()).toHaveText('2 photos added.')
  await expect(rosies.getByRole('button', { name: /^Open photo 3 of 3 for note on GBA101/i })).toBeVisible()
  await expect(rosies.getByText('Photos by Eyad, Rosie')).toBeVisible()
  await expect(rosies.getByText('This note has 3 photos, the most it takes.')).toBeVisible()
  await expect(rosies.getByLabel('Add photo to note: Dent on rear door')).toHaveCount(0)
  await expectNoSidewaysScroll(page)
})

test("searching one car and then another in History never shows the first car's note under the second", async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  const mine = await openCar(page, 'GBA101')
  const form = await addNote(mine, 'Dent on rear door')
  await form.getByRole('button', { name: 'Save note' }).click()
  await expect(mine.getByText('Dent on rear door')).toBeVisible()

  await page.getByRole('link', { name: 'History', exact: true }).click()
  const rego = page.getByRole('search', { name: 'Filter the history' }).getByLabel('Rego')
  await rego.fill('GBA101')
  await expect(page.getByRole('region', { name: 'Notes and photos', exact: true }).getByText('Dent on rear door')).toBeVisible()
  await rego.fill('GBA202')
  await expect(page.getByRole('region', { name: 'History of GBA202' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Notes and photos', exact: true }).getByRole('listitem').filter({ hasText: 'Car note' })).toHaveCount(0)
  await expect(page.getByText('Dent on rear door')).toHaveCount(0)
})
