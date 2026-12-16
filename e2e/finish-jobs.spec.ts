import { expect, test, type Page } from '@playwright/test'
import { openTab, pickFor, pickPriority, switchPerson } from './helpers.ts'

/** Phase 36: Finish for Move car and Fill tank, and the mechanics' queue on My jobs (demo mode). */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function send(page: Page, fill: (form: ReturnType<Page['getByRole']>) => Promise<void>, to: string) {
  await page.getByRole('button', { name: 'Send a job' }).first().click()
  const form = page.getByRole('form', { name: 'Send a job' })
  // The job type first: it decides who the For list offers (a Service job only the mechanics).
  await fill(form)
  await pickFor(form, to)
  // High, so it is first in the queue, ahead of the sample jobs.
  await pickPriority(form, 'high')
  await form.getByRole('button', { name: `Send to ${to}` }).click()
  await expect(page.getByRole('status')).toContainText('Sent to')
}

/** Charlie's sample jobs come first in the queue (Any groomer before his own): work through them until the Now card is the one sent. */
async function workUntil(page: Page, text: string) {
  const now = page.getByRole('region', { name: 'Now' })
  for (let i = 0; i < 6 && !(await now.getByText(text).count()); i++) {
    await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
    await now.getByRole('button', { name: 'Finish', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('status')).toContainText('Finished')
  }
}

test('a Move car asks the driver for the bay on Finish, and puts the car there', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await send(
    page,
    async (form) => {
      await form.getByRole('button', { name: 'Move car', exact: true }).click()
      await form.getByLabel('Car', { exact: true }).fill('GBA101')
      await form.getByLabel('To').selectOption('st-david')
    },
    'Charlie',
  )
  await signInAs(page, 'Charlie')
  await workUntil(page, 'GBA101')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
  const now = page.getByRole('region', { name: 'Now' })
  await expect(now).toContainText('To St David St')
  await now.getByRole('button', { name: 'Finish', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /Finish: Move car GBA101/ })
  await expect(dialog.getByText('Bay in St David St for GBA101')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Done' })).toBeDisabled()
  await expect(dialog.getByText('Pick a bay to finish this job.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Pick a bay' }).click()
  const picker = page.getByRole('dialog', { name: 'Pick a bay in St David St' })
  await picker.getByLabel('Choose from a list').selectOption({ index: 1 })
  await expect(dialog.getByRole('button', { name: 'Change' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Done' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('Finished')
  await page.goto('/yards?car=GBA101')
  await expect(page.getByRole('dialog', { name: /GBA101/ })).toContainText('St David St')
})

test('Fill tank asks Filled to, starting on what was asked', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await send(
    page,
    async (form) => {
      await form.getByRole('button', { name: 'Fill tank', exact: true }).click()
      await form.getByLabel('Car', { exact: true }).fill('GBB505')
      await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Half' }).click()
    },
    'Charlie',
  )
  await signInAs(page, 'Charlie')
  await workUntil(page, 'GBB505')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).or(page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Start' })).first().click()
  await expect(page.getByRole('region', { name: 'Now' })).toContainText('Fill to Half')
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Finish', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /Finish: Fill tank GBB505/ })
  await expect(dialog.getByRole('group', { name: 'Filled to' }).getByRole('button', { name: 'Half' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: 'Full' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('Finished')
})

test('a mechanic sees the Any mechanic queue on My jobs and works it', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await send(
    page,
    async (form) => {
      await form.getByRole('button', { name: 'Service', exact: true }).click()
      await form.getByLabel('Car', { exact: true }).fill('GBB616')
      await form.getByLabel('Job details').fill('Replace wiper blades')
    },
    'Any mechanic',
  )
  await signInAs(page, 'Kiz')
  await openTab(page, 'My jobs')
  const now = page.getByRole('region', { name: 'Now' })
  // The sample data has Kiz filling a tank (Phase 37): finish that, and the Any mechanic job is next.
  await expect(now).toContainText('Fill tank')
  await now.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('Finished')
  await expect(now).toContainText('Replace wiper blades')
  await now.getByRole('button', { name: "I'm on it" }).click()
  await expect(page.getByRole('status')).toContainText("You're on")
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('status')).toContainText('Finished')
})
