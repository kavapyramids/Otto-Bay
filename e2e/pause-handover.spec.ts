import { expect, test, type Page } from '@playwright/test'
import { openTab, switchPerson } from './helpers.ts'

/** Phase 38: start any job, pause it by starting another, resume it, and hand a job over to a workmate. */

async function signInAs(page: Page, name: string) {
  await switchPerson(page)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await openTab(page, 'My jobs')
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'page scrolls sideways').toBe(true)
}

test('Eyad starts a job, starts another (the first pauses), resumes it, then hands a job to Charlie, who sees Part done', async ({ page }) => {
  await page.goto('/')
  await signInAs(page, 'Eyad')

  // Nothing on the go: I'm on it takes the Any groomer job on the Now card.
  await page.getByRole('region', { name: 'Now' }).getByRole('button', { name: "I'm on it" }).click()
  await expect(page.getByRole('status')).toContainText("You're on")

  // Start another job while one is on the go: no question, and the first one pauses.
  await page.getByRole('button', { name: 'Start: Groom car GBB404' }).click()
  await expect(page.getByRole('status')).toContainText("GBC838 paused. You're on GBB404.")
  const paused = page.getByRole('region', { name: /^Paused/ })
  await expect(paused.getByRole('article', { name: 'Groom car GBC838' })).toContainText('Paused')
  await expectNoSidewaysScroll(page)

  // Resume pauses the one on the go the other way round.
  await paused.getByRole('button', { name: 'Resume: Groom car GBC838' }).click()
  await expect(page.getByRole('status')).toContainText("GBB404 paused. You're on GBC838.")

  // Can't finish on the paused job: pick Charlie, add a note, hand over.
  await paused.getByRole('button', { name: /^Can't finish/ }).click()
  const dialog = page.getByRole('dialog', { name: /Can't finish/ })
  await expect(dialog.getByRole('radio')).not.toHaveCount(0)
  await expect(dialog).not.toContainText('Hemi')
  await dialog.getByRole('radio', { name: /Charlie/ }).check()
  await dialog.getByRole('textbox', { name: /Note/ }).fill('Interior done. Outside still to wash.')
  await dialog.getByRole('button', { name: 'Hand over' }).click()
  await expect(page.getByRole('status')).toContainText('Handed over Groom car GBB404 to Charlie.')
  await expect(page.getByRole('region', { name: /^Paused/ })).toHaveCount(0)

  // Charlie sees it as Part done, from Eyad, with the note.
  await signInAs(page, 'Charlie')
  const card = page.getByRole('article', { name: 'Groom car GBB404' })
  await expect(card).toContainText('Part done')
  await expect(card).toContainText('From Eyad')
  await expect(card).toContainText('Interior done. Outside still to wash.')
  await expect(card).toContainText('Your time starts when you tap Start.')
  await expectNoSidewaysScroll(page)
})
