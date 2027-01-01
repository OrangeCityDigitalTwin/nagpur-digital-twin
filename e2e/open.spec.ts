/**
 * Checked on every run: the app opens on the Fares tab, at the start of the
 * simulated day — 08:28:40 Nagpur time, so a timetable Aqua Line train reaches
 * Sitabuldi at 08:29 in the middle of the opening view (commit 3a65673).
 * An earlier round changed the opening tab to Trips and the check failed;
 * this keeps it from happening again.
 */
import { expect, test } from '@playwright/test'

test('the app opens on the Fares tab at the 08:28:40 start', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  // the selected tab is Fares
  await expect(page.locator('#ui-tab-fares')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#ui-tab-trip')).toHaveAttribute('aria-selected', 'false')
  // the simulated day opens at 08:28:40 in Nagpur time
  await expect(page.locator('.ui-time')).toHaveText(/^08:2\d$/)
  expect(errors).toEqual([])
})