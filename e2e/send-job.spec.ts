import { expect, test, type Page } from '@playwright/test'
import { pickFor, pickPriority, switchPerson } from './helpers.ts'

/** Phase 36: the Send a job panel with its five job types (demo mode). */

async function signInAs(page: Page, name: string) {
  await page.goto('/')
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

async function openPanel(page: Page) {
  await page.getByRole('button', { name: 'Send a job' }).first().click()
  return page.getByRole('form', { name: 'Send a job' })
}

test('the panel has five job buttons, the Service team and a status line for the car found', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await expect(form.getByRole('group', { name: 'Job' }).getByRole('button')).toHaveText(['Groom', 'Fill tank', 'Move car', 'Service', 'Other'])
  await expect(form.getByRole('radio', { name: /^Service team/ })).toBeVisible()
  await form.getByLabel('Car', { exact: true }).fill('GBA101')
  await expect(form.getByText('GBA101 becomes Needs groom when this is sent')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Now' })).toHaveAttribute('aria-pressed', 'true')
})

test('a Fill tank job asks how much, and a second open Fill tank on the same car is refused in the panel', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await form.getByRole('button', { name: 'Fill tank' }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBA202')
  await form.getByRole('button', { name: /^Send to / }).click()
  await expect(form.getByRole('alert')).toHaveText('Pick Half or Full.')
  await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Full' }).click()
  await pickPriority(form, 'low')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Any groomer')

  const again = await openPanel(page)
  await again.getByRole('button', { name: 'Fill tank' }).click()
  await again.getByLabel('Car', { exact: true }).fill('GBA202')
  await again.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Half' }).click()
  await again.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(again.getByRole('alert')).toHaveText('GBA202 already has a Fill tank job waiting.')
})

test('Move car needs a car on the list and a yard, and a car to bring back can be added', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await form.getByRole('button', { name: 'Move car' }).click()
  await form.getByLabel('Car', { exact: true }).fill('ZZZ999')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(form.getByRole('alert')).toHaveText('Move car needs a car that is on the Cars list. ZZZ999 is not on it.')
  await form.getByLabel('Car', { exact: true }).fill('GBA101')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(form.getByRole('alert')).toHaveText('Pick a yard or Another place.')
  await form.getByRole('button', { name: 'Add a car to bring back' }).click()
  await expect(form.getByText('Car to bring back')).toBeVisible()
  await form.getByRole('button', { name: 'Remove' }).click()
  await form.getByLabel('To').selectOption('other')
  await form.getByLabel('Where').fill('the panel shop')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Any groomer')
})

test('a Service job goes to the Service team and says what needs work', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await form.getByRole('button', { name: 'Service' }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBB404')
  await pickFor(form, 'Service team')
  await form.getByRole('button', { name: 'Send to Service team' }).click()
  await expect(form.getByRole('alert')).toHaveText('Say what needs work.')
  await form.getByLabel('What needs work').fill('Replace wiper blades')
  await form.getByRole('button', { name: 'Send to Service team' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to the Service team')
})
