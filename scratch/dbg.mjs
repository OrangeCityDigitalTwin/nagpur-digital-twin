import { chromium } from 'playwright'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 900, height: 600 } })
const logs = []
page.on('console', m => logs.push(m.text()))
page.on('pageerror', e => logs.push('ERR ' + String(e)))
await page.goto('http://localhost:4173/?q=low&at=13:00', { waitUntil: 'networkidle' })
await page.waitForTimeout(6000)
console.log(logs.filter(l => l.includes('PARKED')).slice(0, 6).join('\n') || 'no PARKED logs')
await browser.close()
