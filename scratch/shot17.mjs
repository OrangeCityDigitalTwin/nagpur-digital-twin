// Round-17 check: intro day/phone + night + Sitabuldi fly-to.
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const errs = []
page.on('pageerror', e => errs.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })

await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/chk17-intro-day.png' })

await page.goto('http://localhost:4173/?q=low&at=21:30', { waitUntil: 'networkidle' })
await page.waitForTimeout(7000)
await page.screenshot({ path: '/work/scratch/chk17-intro-night.png' })

const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true })
phone.on('pageerror', e => errs.push(String(e)))
phone.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
await phone.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await phone.waitForTimeout(7000)
await phone.screenshot({ path: '/work/scratch/chk17-intro-phone.png', timeout: 90000 })

console.log(errs.length === 0 ? 'no errors' : errs.join('\n'))
await browser.close()