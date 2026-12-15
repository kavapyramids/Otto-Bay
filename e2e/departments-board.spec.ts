import { expect, test, type Page } from '@playwright/test'
import { openHistory, openTab, pickFor, switchPerson } from './helpers.ts'

/** Phase 36 (batch 2): the Office board's Service team lane and Cars that need service, History's old types, and Reports' department table (demo mode). */
async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}

test('a Service job shows in the Service team lane and under Cars that need service', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await page.getByRole('button', { name: 'Send a job' }).first().click()
  const form = page.getByRole('form', { name: 'Send a job' })
  await form.getByRole('button', { name: 'Service', exact: true }).click()
  await form.getByLabel('Car', { exact: true }).fill('GBB404')
  await form.getByLabel('What needs work').fill('Replace wiper blades')
  await pickFor(form, 'Service team')
  await form.getByRole('button', { name: 'Send to Service team' }).click()
  await expect(page.getByRole('status')).toContainText('Sent to the Service team')

  await signInAs(page, 'Tracy')
  await openTab(page, 'Office')
  const board = page.getByRole('region', { name: 'Jobs by groomer' })
  const lane = board.getByRole('region', { name: 'Service team' })
  await expect(lane).toContainText('Replace wiper blades')
  const cars = page.getByRole('group', { name: 'Cars that need service' }).or(page.locator('details', { hasText: 'Cars that need service' }))
  await expect(cars).toContainText('GBB404')
  await expect(cars).toContainText('Service job waiting for the Service team.')
})

test('History lists the old job types under their own heading', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openHistory(page)
  await expect(page.locator('optgroup[label="Old job types"] option')).toHaveCount(4)
})

test('Reports counts jobs between departments for the days picked, and says why a pick is refused', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Tracy')
  await openTab(page, 'Reports')
  const section = page.getByRole('region', { name: 'Jobs between departments' })
  await expect(section).toBeVisible()
  await section.getByLabel('From').fill('2030-01-01')
  await section.getByLabel('To').fill('2030-01-02')
  await expect(section.getByText('No jobs were sent on these days.')).toBeVisible()
  await section.getByLabel('From').fill('2030-02-01')
  await expect(section.getByRole('alert')).toHaveText('Pick a first day on or before the last day.')
})

test('a groomer or sales person never reaches Reports', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Rosie')
  await page.goto('/reports')
  await expect(page).toHaveURL(/\/office/)
})
