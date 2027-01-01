/**
 * The owner's rule: one missing or broken file must never stop the page.
 * Every data file and every 3D model is taken away in turn; the page must
 * still start each time, with no uncaught script errors.
 */
import { existsSync, readdirSync, renameSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const here = fileURLToPath(new URL('.', import.meta.url))
const dataDir = join(here, '..', 'city', 'public', 'data')
const modelDir = join(here, '..', 'city', 'public', 'models')

test('the page still starts with every data file and model taken away in turn', async ({ page }) => {
  // 30 sequential page loads on software rendering take ~5 minutes, right at the
  // 300 s default; the round-13-c merge (bigger models, more scene detail) pushed
  // it over. Give the loop real headroom instead of racing the timeout.
  test.setTimeout(600_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  const files: string[] = []
  for (const f of readdirSync(dataDir)) {
    if (f.endsWith('.json')) files.push(join(dataDir, f))
  }
  // All 750+ tile files at once: the directory itself moves aside, then comes back.
  files.push(join(dataDir, 'tiles'))
  for (const f of readdirSync(modelDir)) {
    if (f.endsWith('.glb')) files.push(join(modelDir, f))
  }

  for (const file of files) {
    const off = `${file}.off`
    expect(existsSync(file), `${basename(file)} should exist before the test`).toBe(true)
    errors.length = 0
    renameSync(file, off)
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      // The first picture must appear: a visible canvas, no full-screen blocker.
      await page.waitForSelector('canvas', { timeout: 20_000 })
      await expect(page.locator('canvas')).toBeVisible()
      // Give the page time to fetch what it can and fail where the file is missing.
      await page.waitForTimeout(4000)
      expect(errors, `uncaught errors with ${basename(file)} missing`).toEqual([])
    } finally {
      renameSync(off, file)
    }
  }
})