import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { createApp } from '../src/api.ts'

const dir = await mkdtemp(join(tmpdir(), 'becoming-journey-'))
const liveVision = process.env.BECOMING_LIVE_VISION === '1'
if (liveVision) process.loadEnvFile('.env')
const app = createApp({ folder: dir, visionAvailable: liveVision })
let browser
try {
  const url = await app.listen({ host: '127.0.0.1', port: 0 })
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  const page = await context.newPage()
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  await page.goto(url)
  await page.getByRole('heading', { name: '마음에 남은 장면.' }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  if (process.env.BECOMING_SCREENSHOTS)
    await page.screenshot({
      path: join(process.env.BECOMING_SCREENSHOTS, 'becoming-mobile.png'),
      fullPage: true,
    })
  await page
    .getByLabel('레퍼런스 사진', { exact: true })
    .setInputFiles('public/references/light.webp')
  await button(page, '정사각형 자르기').click()
  await page.getByRole('slider').fill('75')
  if (liveVision) await page.getByLabel(/선택한 사진을 OpenAI/).check()
  await button(page, '사진으로 이어가기').click()
  if (liveVision)
    await page.getByText('AI가 읽은 장면', { exact: true }).waitFor({ timeout: 45000 })
  await page.getByRole('heading', { name: '조금 더 알고 싶은 점' }).waitFor()
  await button(page, '지금은 건너뛰기').click()
  await page.getByRole('heading', { name: '미정으로 남긴 점' }).waitFor()
  await button(page, '내 보드 저장').click()
  await page.getByRole('heading', { name: '나의 추구미 보드.' }).waitFor()
  await page.close()
  const again = await context.newPage()
  await again.goto(url)
  await again.getByRole('heading', { name: '나의 추구미 보드.' }).waitFor()
  assert.equal(
    await again
      .getByAltText('내 레퍼런스 1')
      .evaluate((img) => img.complete && img.naturalWidth > 0),
    true,
  )
  await button(again, '보드 이어서 편집').click()
  await button(again, '내 뜻 적기').click()
  await again.getByLabel('내가 느낀 점').fill('옷보다 빛이 만드는 고요함이 좋아요')
  await again.getByLabel('보기 좋아요').check()
  await button(again, '표현 반영').click()
  await again.getByRole('heading', { name: '지금 확인한 방향' }).waitFor()
  await button(again, '표현 고치기').click()
  await again
    .getByLabel('표현 고치기', { exact: true })
    .fill('부드러운 빛과 단정한 옷깃을 간직하고 싶어요')
  await button(again, '표현 반영').click()
  await button(again, '내 보드 저장').click()
  await again.reload()
  await again.getByText('부드러운 빛과 단정한 옷깃을 간직하고 싶어요', { exact: true }).waitFor()
  assert.equal(
    await again.getByText('옷보다 빛이 만드는 고요함이 좋아요', { exact: true }).count(),
    0,
  )
  await button(again, '보드 삭제').click()
  await button(again, '삭제 확인').click()
  await again.getByRole('heading', { name: '마음에 남은 장면.' }).waitFor()
  await again.setViewportSize({ width: 1320, height: 880 })
  if (process.env.BECOMING_SCREENSHOTS)
    await again.screenshot({
      path: join(process.env.BECOMING_SCREENSHOTS, 'becoming-desktop.png'),
      fullPage: true,
    })
  await button(again, '글로 시작하기').click()
  await again.getByLabel('내가 느낀 점').fill('햇빛이 비치는 창가를 좋아해요')
  await button(again, '표현 반영').click()
  await again.getByRole('heading', { name: '지금 확인한 방향' }).waitFor()
  await button(again, '내 보드 저장').click()
  await again.getByRole('heading', { name: '나의 추구미 보드.' }).waitFor()
  assert.deepEqual(errors, [])
  if (liveVision) console.log('PASS · real vision result shown for the generated ribbon reference')
  console.log(
    'PASS · mobile photo, crop, skip, draft, reopen, correction, save, delete and text-only board',
  )
} finally {
  await browser?.close()
  await app.close()
  await rm(dir, { recursive: true, force: true })
}
