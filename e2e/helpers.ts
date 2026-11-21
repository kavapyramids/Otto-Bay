import type { Page } from '@playwright/test'

/** Opens the header's name menu. */
export async function openAccountMenu(page: Page) {
  const button = page.locator('#account-button')
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
}

/** Types into Find a rego. On a phone the box is behind the search icon, so open that first. */
export async function findRego(page: Page, text: string) {
  const icon = page.getByRole('button', { name: 'Open search' })
  if ((await icon.isVisible()) && (await icon.getAttribute('aria-expanded')) !== 'true') await icon.click()
  await page.getByRole('searchbox', { name: 'Search the yards' }).fill(text)
}

/** Goes to a tab by its name (Office, Map, Reports, Staff, My jobs). */
export async function openTab(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Dashboards' }).getByRole('link', { name }).click()
}

/** Signs out through the name menu (does nothing on the sign-in screen, where nobody is signed in). */
export async function switchPerson(page: Page) {
  if (!(await page.locator('#account-button').isVisible())) return
  await openAccountMenu(page)
  await page.getByRole('button', { name: 'Switch person' }).click()
}
