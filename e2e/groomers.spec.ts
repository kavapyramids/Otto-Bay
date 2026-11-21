import { expect, test, type Page } from '@playwright/test'

/** Phase 8: more than one groomer (demo store: Eyad and Charlie, Charlie has GBB616, Any groomer has GBC838). */

async function signInAs(page: Page, name: string) {
  const switcher = page.getByRole('button', { name: 'Switch person' })
  if (await switcher.isVisible()) await switcher.click()
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

const board = (page: Page) => page.getByRole('region', { name: 'Task board' })
const card = (page: Page, name: string) => page.getByRole('article', { name })
const status = (page: Page) => page.getByRole('region', { name: 'Groomer status' })
const upNext = (page: Page) => page.getByRole('region', { name: /^Up next/ })

async function sendTo(page: Page, rego: string, to: string, priority = 'low') {
  await page.getByLabel('Rego').fill(rego)
  await page.getByLabel('Priority').selectOption(priority)
  await page.locator('select[name="for"]').selectOption({ label: to })
  await page.getByRole('button', { name: `Send to ${to}` }).click()
}

test('a job for Any groomer is taken with I\'m on it, finished, and the office sees who is on it', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await sendTo(page, 'GBX100', 'Any groomer', 'high')
  await expect(page.getByRole('status')).toContainText('Sent to Any groomer')

  await signInAs(page, 'Charlie')
  await expect(card(page, 'Groom car GBX100')).toBeVisible()
  await page.getByRole('button', { name: "I'm on it" }).click()

  await signInAs(page, 'Rosie')
  await expect(status(page).getByText('Charlie: on GBX100')).toBeVisible()

  await signInAs(page, 'Charlie')
  await page.getByRole('button', { name: 'Finish' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: /^Done today/ })).toBeVisible()

  await signInAs(page, 'Rosie')
  await expect(status(page).getByText('Charlie: free')).toBeVisible()
  await expect(board(page).getByRole('heading', { name: /^Done today/ })).toBeVisible()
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
  await board(page).getByRole('article', { name: 'Groom car GBX200' }).getByRole('button', { name: 'Edit' }).click()
  await board(page).getByRole('form', { name: 'Change this job' }).locator('select[name="for"]').selectOption({ label: 'Eyad' })
  await board(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(board(page).getByRole('article', { name: 'Groom car GBX200' })).toContainText('For Eyad')

  await signInAs(page, 'Charlie')
  await expect(card(page, 'Groom car GBX200')).toHaveCount(0)
  await signInAs(page, 'Eyad')
  await expect(upNext(page).getByRole('article', { name: 'Groom car GBX200' })).toBeVisible()
})

test('a manager hides a groomer: refused mid-job, then their queued jobs move to Any groomer', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Charlie')
  await page.getByRole('button', { name: "I'm on it" }).click()

  await signInAs(page, 'Tracy')
  await expect(status(page).getByText('Charlie: on GBC838')).toBeVisible()
  await page.getByRole('button', { name: 'Hide Charlie' }).click()
  await expect(page.getByRole('alert')).toContainText("Charlie has a job in progress. Try again once it's finished.")

  // Put the job back, and the hide goes through.
  await board(page).getByRole('article', { name: 'Move to main yard GBC838' }).getByRole('button', { name: 'Put back in queue' }).click()
  await page.getByRole('button', { name: 'Hide Charlie' }).click()
  await page.getByRole('button', { name: 'Hide', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Hide Charlie' })).toHaveCount(0)
  await expect(status(page).getByText(/^Charlie: /)).toHaveCount(0)
  await expect(status(page).getByText('2 jobs waiting for Any groomer')).toBeVisible()
  await expect(board(page).getByRole('article', { name: 'Groom car GBB616' })).toContainText('Any groomer')

  await page.getByRole('button', { name: 'Switch person' }).click()
  await expect(page.getByRole('button', { name: /^Charlie/ })).toHaveCount(0)
})

test('a manager puts an in-progress job back in the queue, then gives it to another groomer', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await page.getByRole('button', { name: "I'm on it" }).click()

  await signInAs(page, 'Tracy')
  const job = (name = 'Move to main yard GBC838') => board(page).getByRole('article', { name })
  await job().getByRole('button', { name: 'Put back in queue' }).click()
  await expect(job()).toContainText('For Eyad')
  await expect(job().getByRole('button', { name: 'Put back in queue' })).toHaveCount(0)

  await signInAs(page, 'Eyad')
  await page.getByRole('button', { name: 'Start' }).click()
  await signInAs(page, 'Tracy')
  await board(page).getByLabel('Give Move to main yard GBC838 to another groomer').selectOption({ label: 'Charlie' })
  await expect(job()).toContainText('For Charlie')
  await expect(status(page).getByText('Eyad: free')).toBeVisible()
})

test('a note added when a car is moved shows in the car history', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')
  await page.getByRole('searchbox', { name: 'Search the yards' }).fill('GBA202')
  await page.getByRole('list', { name: 'Matching cars' }).getByRole('link', { name: /GBA202/ }).click()
  await page.locator('select[name="place"]').selectOption({ index: 1 })
  await page.getByLabel('Note (optional)').fill('Came back from the panel shop')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await page.goto('/history?rego=GBA202')
  await expect(page.getByRole('list', { name: 'Car changes' })).toContainText('Added or moved by Eyad')
  await expect(page.getByRole('list', { name: 'Car changes' })).toContainText('Came back from the panel shop')
})
