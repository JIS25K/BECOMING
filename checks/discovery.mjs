// Uses only repository-generated images and scripted choices in a disposable browser.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const live = process.env.DISCOVERY_LIVE,
  origin = process.env.LAB_ORIGIN || 'http://127.0.0.1:4173';
if (live && !['openai', 'gemini', 'local'].includes(live))
  throw Error('DISCOVERY_LIVE must be openai, gemini or local');
const dir = await mkdtemp(join(tmpdir(), 'becoming-personal-'));
const requests = [],
  errors = [],
  observations = [];
let context,
  page,
  failOnce = !live;
const plan = {
  meaning: '테스트 의미',
  action: '소매 한 번 접기',
  keep: '그대로 두기',
  observe: '손목선의 차이',
};
const outputs = {
  direct: plan,
  action: plan,
  matched: plan,
  discovery: { pair: 'P2 / P3' },
  revise: { meaning: '교정된 해석', change: '선', unknown: '다음 사진' },
  before: { pick: 'V2', reason: '선' },
  after: { pick: 'V1', reason: '소매' },
};
for (const n of [1, 2])
  for (const key of ['name', 'evidence', 'against', 'near', 'anchor'])
    outputs.discovery[key + n] =
      key === 'anchor' ? 'A' + n : '테스트 ' + key + n;
async function launch() {
  context = await chromium.launchPersistentContext(dir, {
    channel: 'chrome',
    headless: true,
  });
  page = context.pages()[0];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(live ? 240000 : 10000);
  page.on('request', (req) => {
    if (req.url().startsWith('http'))
      assert.equal(new URL(req.url()).origin, origin);
    if (req.method() === 'POST') requests.push(req.postDataJSON());
  });
  if (!live)
    await page.route('**/api/discovery', async (route) => {
      const req = route.request();
      if (req.method() === 'GET')
        return route.fulfill({
          json: {
            openai: { ready: true, model: 'fixture' },
            gemini: { ready: true, model: 'fixture' },
            local: { ready: true, model: 'fixture-local' },
            consentVersion: 'personal-discovery-1',
          },
        });
      const { job } = req.postDataJSON();
      if (job === 'after' && failOnce) {
        failOnce = false;
        return route.fulfill({
          status: 502,
          json: { error: '검사용 일시 실패' },
        });
      }
      return route.fulfill({
        json: {
          job,
          output: outputs[job],
          provider: req.postDataJSON().provider,
          model: 'fixture',
          promptVersion: 'fixture',
          elapsedMs: 1,
          inputHash: 'test-only',
          at: new Date().toISOString(),
        },
      });
    });
  page.on('response', async (r) => {
    if (r.request().method() === 'POST' && r.url().endsWith('/api/discovery')) {
      const result = await r.json().catch(() => ({}));
      console.log(
        r.request().postDataJSON().job,
        r.status(),
        result.model || result.error,
        result.elapsedMs,
      );
      if (live && result.output) observations.push(result);
    }
  });
}
const btn = (name) => page.getByRole('button', { name, exact: true });
try {
  await launch();
  await page.goto(origin + '/discovery');
  await page.locator('#availability').filter({ hasText: '·' }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  assert.equal(await btn('회차 시작').isDisabled(), true);
  if (live) await page.locator('#provider').selectOption(live);
  await page
    .locator('#files-A')
    .setInputFiles([1, 2, 3].map((i) => 'public/examples/look-' + i + '.webp'));
  await page.getByText('A3 · 제공 사진').waitFor();
  await page.locator('#rights').check();
  await page.locator('#consent').check();
  assert.equal(requests.length, 0);
  assert.equal(
    await btn('회차 시작').isEnabled(),
    true,
    'Selected provider is not configured or consent is incomplete',
  );
  await btn('회차 시작').click();
  await btn('추구미 가설과 비교 사진 찾기').click();
  await Promise.race([
    btn('둘 다').waitFor(),
    btn('같은 후보로 한 번 재탐색').waitFor(),
  ]);
  if (await btn('같은 후보로 한 번 재탐색').isVisible())
    await btn('같은 후보로 한 번 재탐색').click();
  await btn('둘 다').waitFor();
  assert.equal(
    await page.getByRole('heading', { name: '내 선택과 두 가지 해석' }).count(),
    0,
  );
  await page
    .getByLabel('선택의 이유 (선택 사항)')
    .fill('시험 입력 · 두 옷의 선이 모두 좋음');
  await btn('둘 다').click();
  await page
    .getByLabel(/^내 뜻으로 고치기/)
    .fill('시험 입력 · 색보다 소매의 선을 직접 시도하고 싶다.');
  await btn('내 해석 저장').click();
  await btn('교정 반영하고 새 사진 예측하기').click();
  if (!live) {
    await page.getByText('검사용 일시 실패', { exact: true }).last().waitFor();
    await page.reload();
    await btn('교정 반영하고 새 사진 예측하기').click();
  }
  await btn('V1').waitFor();
  assert.equal(
    await page
      .getByRole('heading', { name: '새 사진에서 확인한 선택' })
      .count(),
    0,
  );
  await btn('V1').click();
  await btn('두 방식의 실현 제안 받기').click();
  await page
    .getByLabel('다시 쓰고 싶은 과정')
    .selectOption('한 번에 직접 묻기');
  await page.getByLabel(/^결정한 이유/).fill('자동화된 동선 검사');
  await btn('내 평가 저장').click();
  await page.getByText('이 기기에 평가를 저장했습니다.').waitFor();
  const url = page.url(),
    count = requests.length;
  const get = (job) => requests.find((r) => r.job === job);
  assert.equal(get('direct').board, get('discovery').board);
  assert.deepEqual(get('direct').context, get('discovery').context);
  assert.equal(get('before').board, get('after').board);
  assert.notEqual(get('before').board, get('discovery').board);
  assert.ok(
    !('feedback' in get('before')) &&
      !('personal' in get('before')) &&
      !('checkChoice' in get('after')),
  );
  assert.equal(get('action').board, get('matched').board);
  assert.deepEqual(get('action').feedback, get('matched').feedback);
  assert.equal(
    get('action').feedback.blindReason,
    '시험 입력 · 두 옷의 선이 모두 좋음',
  );
  assert.ok(
    !('hypotheses' in get('matched')) && !('personal' in get('matched')),
  );
  assert.equal(requests.filter((r) => r.job === 'before').length, 1);
  await context.close();
  await launch();
  await page.goto(url);
  await page
    .getByRole('heading', { name: '같은 피드백으로 만든 두 제안' })
    .waitFor();
  if (process.env.DISCOVERY_SCREENSHOT) {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page
      .getByRole('heading', { name: '같은 피드백으로 만든 두 제안' })
      .locator('..')
      .screenshot({ path: process.env.DISCOVERY_SCREENSHOT });
  }
  assert.equal(
    await page.getByLabel(/^결정한 이유/).inputValue(),
    '자동화된 동선 검사',
  );
  assert.equal(requests.length, count);
  page.once('dialog', (d) => d.accept());
  await btn('이후 모델 전송 중단').click();
  await page
    .getByText('동의를 철회해 모델 전송을 중단한 회차입니다.')
    .waitFor();
  page.once('dialog', (d) => d.accept());
  await btn('이 회차 삭제').click();
  await page.waitForURL(origin + '/discovery');
  assert.equal(requests.length, count);
  assert.deepEqual(errors, []);
  if (live)
    for (const x of observations)
      console.log(x.job, JSON.stringify(x.output), JSON.stringify(x.usage));
  console.log(
    'PASS · consent, withheld predictions, matched inputs, feedback, local assessment, restart and deletion',
    live || 'fixture',
  );
} finally {
  await context?.close();
  await rm(dir, { recursive: true, force: true });
}
