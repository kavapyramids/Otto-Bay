import { expect, test, type Page } from '@playwright/test'
import { openTab, findRego, lane, openEditDetails, pickFor, sendJob, switchPerson, unfold } from './helpers.ts'

/** Phase 8: more than one groomer (demo store: Eyad and Charlie, Charlie has GBB616, Any groomer has GBC838). */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  // A groomer lands on My jobs; these specs start from My jobs.
  if (name === 'Eyad' || name === 'Charlie') await openTab(page, 'My jobs')
}

const board = (page: Page) => page.getByRole('region', { name: 'Jobs on the board' })
const card = (page: Page, name: string) => page.getByRole('article', { name })
const upNext = (page: Page) => page.getByRole('region', { name: /^Up next/ })

const sendTo = sendJob

test('a job for Any groomer is taken with I\'m on it, finished, and the office sees who is on it', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await sendTo(page, 'GBX100', 'Any groomer', 'high')
  await expect(page.getByRole('status')).toContainText('Sent to Any groomer')

  await signInAs(page, 'Charlie')
  await expect(card(page, 'Groom car GBX100')).toBeVisible()
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()

  await signInAs(page, 'Rosie')
  const charlie = await lane(page, 'Charlie')
  await expect(charlie).toContainText('Busy')
  await expect(charlie).toContainText('GBX100')

  await signInAs(page, 'Charlie')
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: /^Done today/ })).toBeVisible()

  await signInAs(page, 'Rosie')
  await expect(await lane(page, 'Charlie')).toContainText('Free')
  await expect(page.getByRole('heading', { name: 'Done today', exact: true })).toBeVisible()
})

test('the For picker puts a job in that groomer\'s Up next, and editing For moves it', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await sendTo(page, 'GBX200', 'Charlie')

  await signInAs(page, 'Charlie')
  await expect(upNext(page).getByRole('article', { name: 'Groom car GBX200' })).toBeVisible()
  await signInAs(page, 'Eyad')
  await expect(card(page, 'Groom car GBX200')).toHaveCount(0)

  await signInAs(page, 'Rosie')
  await unfold(page, 'Charlie')
  await board(page).getByRole('article', { name: 'Groom car GBX200' }).getByRole('button', { name: /show details/ }).click()
  await page.getByRole('dialog', { name: 'Groom car' }).getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('form', { name: 'Change this job' })
  await pickFor(edit, 'Eyad')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect((await lane(page, 'Eyad')).getByRole('article', { name: 'Groom car GBX200' })).not.toContainText('For ')

  await signInAs(page, 'Charlie')
  await expect(card(page, 'Groom car GBX200')).toHaveCount(0)
  await signInAs(page, 'Eyad')
  await expect(upNext(page).getByRole('article', { name: 'Groom car GBX200' })).toBeVisible()
})

test('a manager hides a groomer on the Staff page: refused mid-job, then their queued jobs move to Any groomer', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Charlie')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()

  await signInAs(page, 'Tracy')
  await expect(await lane(page, 'Charlie')).toContainText('Busy')
  await openTab(page, 'Staff')
  await page.getByRole('button', { name: 'Manage Charlie' }).click()
  await page.getByRole('button', { name: 'Hide Charlie' }).click()
  await expect(page.getByRole('alert')).toContainText("Charlie has a job in progress. Try again once it's finished.")
  await page.keyboard.press('Escape')

  // Put the job back on the Office board, and the hide goes through.
  await openTab(page, 'Office')
  const putBack = board(page).getByRole('article', { name: 'Groom car GBC838' }).getByRole('button', { name: 'Put back in queue' })
  await putBack.click()
  // It asks first.
  await putBack.click()
  await openTab(page, 'Staff')
  await page.getByRole('button', { name: 'Manage Charlie' }).click()
  await page.getByRole('button', { name: 'Hide Charlie' }).click()
  await page.getByRole('button', { name: 'Hide', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Manage Charlie' })).toHaveCount(0)
  await openTab(page, 'Office')
  await expect(board(page).getByRole('region', { name: 'Charlie', exact: true })).toHaveCount(0)
  const any = await lane(page, 'Any groomer')
  await expect(any).toContainText('2 waiting')
  await expect(any.getByRole('article', { name: 'Groom car GBB616' })).toContainText('Any groomer')

  await switchPerson(page)
  await expect(page.getByRole('button', { name: /^Charlie/ })).toHaveCount(0)
})

test('a manager puts an in-progress job back in the queue, then hands it over to another groomer', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()

  await signInAs(page, 'Tracy')
  const job = (name = 'Groom car GBC838') => board(page).getByRole('article', { name })
  await job().getByRole('button', { name: 'Put back in queue' }).click()
  // It asks first, and nothing has moved until the answer.
  await expect(job().getByRole('group', { name: 'Are you sure?' })).toBeVisible()
  await job().getByRole('button', { name: 'Put back in queue' }).click()
  // The card sits in Eyad's column, which already says who it's for, so it has no "For" line.
  await expect((await lane(page, 'Eyad')).getByRole('article', { name: 'Groom car GBC838' })).toBeVisible()
  await expect(job().getByRole('button', { name: 'Put back in queue' })).toHaveCount(0)

  await signInAs(page, 'Eyad')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' }).click()
  await signInAs(page, 'Tracy')
  await job().getByRole('button', { name: 'Hand over' }).click()
  const dialog = page.getByRole('dialog', { name: 'Hand over: Groom car GBC838' })
  await dialog.getByRole('radio', { name: /Charlie/ }).check()
  await dialog.getByRole('button', { name: 'Hand over', exact: true }).click()
  await expect((await lane(page, 'Charlie')).getByRole('article', { name: 'Groom car GBC838' })).toBeVisible()
  await expect(await lane(page, 'Eyad')).toContainText('Free')
})

test('a move and a note in the car\'s Notes both show in the car history (Phase 30: one place for notes)', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await findRego(page, 'GBA202')
  await page.getByRole('list', { name: 'Matching cars' }).getByRole('link', { name: /GBA202/ }).click()
  // Phase 38: the fields sit in the Edit details fold, shut until opened.
  await openEditDetails(page.getByRole('dialog'))
  // Phase 30: the Bay is chosen on a small map of the yard, not from a drop-down.
  await page.getByRole('button', { name: 'Choose on a map' }).click()
  await page.getByRole('dialog', { name: 'Choose a bay' }).getByRole('button', { name: /, free$/ }).first().click()
  await expect(page.getByLabel('Note (optional)')).toHaveCount(0)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const notes = page.getByRole('region', { name: 'Notes and photos', exact: true })
  await notes.getByRole('button', { name: 'Add a note' }).click()
  await notes.getByLabel('Note', { exact: true }).fill('Came back from the panel shop')
  await notes.getByRole('button', { name: 'Save note' }).click()
  await expect(notes.getByText('Came back from the panel shop')).toBeVisible()

  await page.goto('/history?rego=GBA202')
  // Phase 33: a move into a different bay says where it went.
  await expect(page.getByRole('list', { name: 'Car changes' })).toContainText(/Moved to .+ by Eyad/)
  await expect(page.getByRole('region', { name: 'Notes and photos', exact: true })).toContainText('Came back from the panel shop')
})
