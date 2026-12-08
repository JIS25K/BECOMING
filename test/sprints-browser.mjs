import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { currentRevision, sprintSnapshot } from '../src/sprints.ts'

const root = await mkdtemp(join(tmpdir(), 'becoming-sprints-'))
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
const node = (...args) => execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
let server, browser
try {
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Sprint Test')
  git('config', 'user.email', 'test@example.invalid')
  git('commit', '-q', '--allow-empty', '-m', '기준점')
  for (const path of [
    'src/sprints.ts',
    'scripts/sprint-file.mjs',
    'public/sprints.html',
    'public/sprints.js',
    'public/device-test.js',
    'public/client-id.js',
    'public/sprints.css',
    'public/mark.webp',
  ]) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await cp(resolve(path), join(root, path))
  }
  const catalog = JSON.parse(await readFile('docs/sprints.json', 'utf8'))
  catalog.since = git('rev-parse', 'HEAD')
  await mkdir(join(root, 'docs'))
  await writeFile(join(root, 'docs/sprints.json'), JSON.stringify(catalog))
  git('add', 'src', 'scripts', 'public', 'docs')
  git('commit', '-q', '-m', '체크리스트 시작')
  node('scripts/sprint-file.mjs', '--install')
  const hook = join(root, '.git/hooks/post-commit')
  const installed = await readFile(hook, 'utf8')
  await writeFile(hook, '#!/bin/sh\nexit 0\n')
  assert.throws(() =>
    execFileSync(process.execPath, ['scripts/sprint-file.mjs', '--install'], {
      cwd: root,
      stdio: 'pipe',
    }),
  )
  assert.equal(await readFile(hook, 'utf8'), '#!/bin/sh\nexit 0\n')
  await writeFile(hook, installed)
  const script = resolve('src/main.ts')
  server = spawn(process.execPath, [script], {
    cwd: root,
    env: { ...process.env, PORT: '0', BECOMING_DATA_DIR: join(root, 'database') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const url = await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.once('exit', () => reject(Error('서버 시작 실패')))
    server.stdout.on('data', (buf) => {
      const match = String(buf).match(/http:\/\/127\.0\.0\.1:\d+/)
      if (match) resolve(match[0])
    })
  })
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  // Separate active windows exercise both HTTP and file opens without reloading.
  const served = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const disk = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await Promise.all([
    served.goto(url + '/sprints.html'),
    disk.goto(pathToFileURL(join(root, 'public/sprints.html')).href),
  ])
  const pages = [served, disk]
  for (const page of pages) {
    await page.getByText('체크리스트 시작', { exact: true }).waitFor()
    await page.getByRole('combobox', { name: '작업 상태', exact: true }).selectOption('verify')
    assert.equal(await page.locator('#checklist li').count(), 1)
    await page.locator('#checklist summary').first().click()
    await page.locator('#checklist details[open]').first().waitFor()
  }
  // Uncommitted catalog edits must not leak into either dashboard.
  await writeFile(join(root, 'docs/sprints.json'), JSON.stringify({ ...catalog, sprints: [] }))
  git(
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    '테스트 기기 검증',
    '-m',
    'Sprint-Check: device done | 테스트에서 검증 결과 표시를 확인했다.\nSprint-Check: sprint-board doing',
  )
  const head = git('rev-parse', 'HEAD')
  for (const page of pages) {
    await page.getByText('테스트 기기 검증', { exact: true }).waitFor({ timeout: 8000 })
    assert.ok((await page.locator('#revision').textContent()).includes(head.slice(0, 7)))
    assert.equal(await page.locator('#filter').inputValue(), 'verify')
    await page.getByText('이 상태의 작업이 없습니다.').waitFor()
    await page.locator('#filter').selectOption('done')
    const item = page.locator('details').filter({ hasText: '실제 휴대폰에서 사진 여정 확인' })
    if ((await item.getAttribute('open')) === null) await item.locator('summary').click()
    await item.getByText('테스트에서 검증 결과 표시를 확인했다.', { exact: false }).waitFor()
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    )
  }
  git('commit', '-q', '--allow-empty', '-m', '일반 변경 기록')
  for (const page of pages)
    await page.getByText('일반 변경 기록', { exact: true }).waitFor({ timeout: 8000 })
  const state = await sprintSnapshot(root, await currentRevision(root))
  assert.equal(state.sprints.flatMap((s) => s.items).find((i) => i.id === 'device').commit, head)
  assert.equal(state.commits[0].items.length, 0)
  console.log(
    'PASS · opened HTML and HTTP dashboard update after commits; checklist evidence, filters, plain commits and hook preservation verified',
  )
} finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
  }
  await rm(root, { recursive: true, force: true })
}
