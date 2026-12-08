import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { createApp } from '../src/api.ts'
import { wifiAddress, phoneAccess } from '../src/phone.ts'

const folder = await mkdtemp(join(tmpdir(), 'becoming-phone-'))
const ip = wifiAddress()
const probe = createServer()
await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve))
const port = probe.address().port
await new Promise((resolve) => probe.close(resolve))
const phone = phoneAccess(ip, port)
const app = createApp({ folder, phone, visionAvailable: false })
let wifi, browser
try {
  const desktop = await app.listen({ host: '127.0.0.1', port })
  wifi = await phone.listen(app)
  assert.equal((await fetch(phone.origin + '/')).status, 403)
  assert.equal((await fetch(phone.origin + '/v1/device-tests')).status, 403)
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  const context = await browser.newContext({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  await page.goto(phone.url)
  await page.getByRole('button', { name: '결과 저장' }).waitFor()
  assert.equal(await page.evaluate(() => window.isSecureContext), false)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  const launch = async () => {
    const tab = context.waitForEvent('page')
    await page.getByRole('link', { name: '앱 열기 · 재열람' }).click()
    return await tab
  }
  const tab = await launch()
  await tab
    .getByLabel('레퍼런스 사진', { exact: true })
    .setInputFiles('public/references/light.webp')
  await button(tab, '정사각형 자르기').waitFor()
  await button(tab, '사진으로 이어가기').click()
  await button(tab, '지금은 건너뛰기').click()
  await button(tab, '내 보드 저장').click()
  await tab.getByRole('heading', { name: '나의 추구미 보드.' }).waitFor()
  assert.equal(await tab.getByAltText('내 레퍼런스 1').count(), 1)
  await tab.close()
  const reopened = await launch()
  await reopened.getByRole('heading', { name: '나의 추구미 보드.' }).waitFor()
  await reopened
    .getByText(/버전 1/)
    .first()
    .waitFor()
  await reopened.getByAltText('내 레퍼런스 1').evaluate((img) => img.decode())
  await reopened.close()
  const dashboard = await browser.newPage()
  await dashboard.goto(desktop + '/sprints.html#device-test')
  await dashboard.locator('#phone-qr[src]').evaluate((img) => img.decode())
  for (const select of await page.locator('#device-steps select').all())
    await select.selectOption('pass')
  await page.getByLabel('기기 · OS · 브라우저').fill('자동화 대역 · 임시 DB')
  await page.getByLabel('실제 휴대폰에서 직접 확인한 결과입니다.').check()
  await button(page, '결과 저장').click()
  await page.getByText('결과를 저장했어요.').waitFor()
  await dashboard
    .locator('#device-history')
    .getByText('자동화 대역 · 임시 DB · 통과')
    .waitFor({ timeout: 10000 })
  await dashboard
    .locator('#checklist details')
    .filter({ hasText: '실제 휴대폰에서 사진 여정 확인' })
    .locator('.state-done')
    .waitFor()
  await dashboard.reload()
  await dashboard.locator('#device-status').filter({ hasText: '최근 결과 · 통과' }).waitFor()
  console.log(
    'PASS · private LAN HTTP origin, paired access, photo selection, save, closed-tab reopen and live dashboard result (Chrome, temporary database)',
  )
} finally {
  await browser?.close()
  if (wifi) await new Promise((resolve) => wifi.close(resolve))
  await app.close()
  await rm(folder, { recursive: true, force: true })
}
