import { expect, test } from '@playwright/test'
import { mapSettled, openTab, switchPerson } from './helpers.ts'

// Not a check: `PHASE37_SHOTS=docs/handoffs/screens/phase-37 npx playwright test --project=desktop phase-37-blocks-shots` writes the
// pictures of the blocks: the editor with one picked and the Map with all four, at 1280 and 375, light and dark.
const shots = process.env.PHASE37_SHOTS

test.skip(!shots, 'set PHASE37_SHOTS to the folder the pictures go in')

for (const [size, width, height] of [['1280', 1280, 800], ['375', 375, 812]] as const)
  for (const theme of ['light', 'dark'] as const)
    test(`blocks at ${size}, ${theme}`, async ({ page }) => {
      test.slow()
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
      await page.goto('/')
      await switchPerson(page)
      await page.getByRole('button', { name: /^Tracy/ }).click()
      await openTab(page, 'Map')
      await page.getByRole('link', { name: 'Edit layout' }).click()
      await page.getByRole('button', { name: 'Add road', exact: true }).click()
      await page.getByRole('button', { name: 'Save' }).click()
      await expect(page.getByText('Saved. The map is updated for everyone.')).toBeVisible()
      // That save stored the yard as it is drawn; now lay one of each kind round it.
      await page.evaluate((look) => {
        const key = Object.keys(localStorage).find((k) => localStorage.getItem(k)!.includes('"sections"'))!
        const state = JSON.parse(localStorage.getItem(key)!)
        const y = state.blocks[0].y
        const block = (id: string, kind: string, name: string | undefined, at: number[]) => ({ id, yardId: 'moorhouse', kind, x: at[0], y: at[1], w: at[2], h: at[3], ...(name ? { name } : {}) })
        state.blocks = [
          block('00000000-0000-4000-8000-000000000001', 'road', 'Service road', [14, y, 330, 32]),
          block('00000000-0000-4000-8000-000000000002', 'footpath', 'Front path', [14, y + 40, 230, 14]),
          block('00000000-0000-4000-8000-000000000003', 'building', 'Workshop', [254, y + 40, 90, 56]),
          block('00000000-0000-4000-8000-000000000004', 'fence', 'South fence', [14, y + 74, 230, 4]),
        ]
        localStorage.setItem(key, JSON.stringify(state))
        document.documentElement.dataset.theme = look
      }, theme)
      await page.goto('/yards/edit?yard=moorhouse')
      await page.getByRole('button', { name: /^Workshop, Building block/ }).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'Block controls' })).toBeVisible()
      await mapSettled(page)
      await page.screenshot({ path: `${shots}/blocks-editor-${size}-${theme}.png` })
      await page.goto('/yards?yard=moorhouse')
      await expect(page.locator('[data-yard-block]')).toHaveCount(4)
      await mapSettled(page)
      await page.locator('[data-map]').scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${shots}/blocks-map-${size}-${theme}.png` })
    })
