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

test('the panel has five job buttons, Any mechanic for jobs a mechanic can do, and a status line for the car found', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await expect(form.getByRole('group', { name: 'Job' }).getByRole('button')).toHaveText(['Groom', 'Fill tank', 'Move car', 'Service', 'Other'])
  // Groom jobs are the groomers' only; Other can go to a mechanic too (owner, 16 Dec 2026).
  await expect(form.getByRole('radio', { name: /^Any mechanic/ })).toHaveCount(0)
  await form.getByRole('button', { name: 'Other', exact: true }).click()
  await expect(form.getByRole('radio', { name: /^Any mechanic/ })).toBeVisible()
  await form.getByRole('button', { name: 'Groom', exact: true }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBA101')
  await expect(form.getByText('GBA101 becomes Needs groom when this is sent')).toBeVisible()
  await expect(form.getByLabel('Time', { exact: true })).toHaveValue('')
  await expect(form.getByText('Now', { exact: true })).toBeVisible()
})

test('a Fill tank job asks how much, and a second open Fill tank on the same car is refused in the panel', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await form.getByRole('button', { name: 'Fill tank', exact: true }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBA202')
  await form.getByRole('button', { name: /^Send to / }).click()
  await expect(form.getByRole('alert')).toHaveText('Pick Half or Full.')
  await form.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Full' }).click()
  await pickPriority(form, 'low')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Any groomer')

  const again = await openPanel(page)
  await again.getByRole('button', { name: 'Fill tank', exact: true }).click()
  await again.getByLabel('Car', { exact: true }).fill('GBA202')
  await again.getByRole('group', { name: 'How much fuel' }).getByRole('button', { name: 'Half' }).click()
  await again.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(again.getByRole('alert')).toHaveText('GBA202 already has a Fill tank job waiting.')
})

test('Move car needs a car on the list and a yard, and a car to bring back can be added', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await form.getByRole('button', { name: 'Move car', exact: true }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBA101')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(form.getByRole('alert')).toHaveText('Pick a yard or Another place.')
  await form.getByLabel('To').selectOption('st-david')
  await form.getByLabel('Car', { exact: true }).fill('ZZZ999')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(form.getByRole('alert')).toHaveText('Move car needs a car that is on the Cars list. ZZZ999 is not on it.')
  await form.getByLabel('Car', { exact: true }).fill('GBA101')
  await form.getByRole('button', { name: 'Add a car to bring back' }).click()
  await expect(form.getByText('Car to bring back')).toBeVisible()
  await form.getByRole('button', { name: 'Remove' }).click()
  await form.getByLabel('To').selectOption('other')
  await form.getByLabel('Where').fill('the panel shop')
  await form.getByRole('button', { name: 'Send to Any groomer' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Any groomer')
})

test('a Service job goes to Any mechanic and needs its Job details', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await form.getByRole('button', { name: 'Service', exact: true }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBB404')
  await expect(form.getByRole('radio', { name: /^Any groomer/ })).toHaveCount(0)
  await expect(form.getByLabel('Job details')).toHaveAttribute('required', '')
  await pickFor(form, 'Any mechanic')
  await form.getByLabel('Job details').fill('Replace wiper blades')
  await form.getByRole('button', { name: 'Send to Any mechanic' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Any mechanic')
})

test('the car pop-up has Send a job and shows the open job, with the new statuses in the Map key', async ({ page }) => {
  await signInAs(page, 'Rosie')
  const form = await openPanel(page)
  await form.getByRole('button', { name: 'Service', exact: true }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBB404')
  await form.getByLabel('Job details').fill('Replace wiper blades')
  await pickFor(form, 'Any mechanic')
  await form.getByRole('button', { name: 'Send to Any mechanic' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to Any mechanic')

  await page.goto('/yards?car=GBB404')
  const popup = page.getByRole('dialog', { name: /GBB404/ })
  await expect(popup.getByRole('group', { name: 'Status of GBB404' })).toContainText('Needs service')
  await expect(popup.getByRole('region', { name: 'Open job' })).toContainText('Replace wiper blades')
  await expect(popup.getByRole('button', { name: 'Needs groom' })).toHaveCount(0)
  await expect(popup.getByRole('link', { name: 'Send a job' })).toHaveCount(1)
  await popup.getByRole('link', { name: 'Send a job' }).click()
  await expect(page.getByRole('form', { name: 'Send a job' }).getByLabel('Car', { exact: true })).toHaveValue('GBB404')
})

test('the Map key names every status', async ({ page }) => {
  await signInAs(page, 'Rosie')
  await page.goto('/yards')
  const key = page.getByRole('list', { name: 'Map key' })
  for (const s of ['Needs groom', 'Being groomed', 'Ready', 'Needs service', 'Being serviced', 'Being filled', 'On the move']) await expect(key).toContainText(s)
})

test('a status in the Map key shows only those cars, and Show all cars brings the rest back', async ({ page }) => {
  await signInAs(page, 'Rosie')
  await page.goto('/yards')
  const key = page.getByRole('list', { name: 'Map key' })
  const ready = key.getByRole('button', { name: /^Ready,/ })
  await ready.click()
  await expect(ready).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Showing Ready only.')).toBeVisible()
  await page.getByRole('button', { name: 'Show all cars' }).click()
  await expect(ready).toHaveAttribute('aria-pressed', 'false')
})
