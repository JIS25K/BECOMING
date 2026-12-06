// Run against the local Lab with Chrome, Playwright and the Ollama vision model.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const origin = process.env.LAB_ORIGIN || 'http://127.0.0.1:4173';
const profile = await mkdtemp(join(tmpdir(), 'becoming-semantic-'));
const files = [1, 2, 3].map((n) => `public/examples/look-${n}.webp`);
const reasons = ['검증용 첫 번째 근거', '검증용 두 번째 근거'];
const requests = [],
  external = [],
  errors = [];
let context;
async function launch() {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: true,
  });
  const page = context.pages()[0];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (req) => {
    if (req.url().startsWith('http') && new URL(req.url()).origin !== origin)
      external.push(req.url());
    if (req.method() === 'POST')
      requests.push({
        path: new URL(req.url()).pathname,
        body: req.postDataJSON(),
      });
  });
  return page;
}
try {
  let page = await launch();
  await page.goto(origin + '/dashboard');
  await page.getByRole('link', { name: 'Aesthetic Semantic Lab' }).click();
  await page.locator('#judgment').waitFor();
  await page.locator('#files').setInputFiles(files.slice(0, 2));
  await page.getByText('비교할 사진을 정확히 세 장 선택해 주세요.').waitFor();
  await page.locator('#files').setInputFiles(files);
  await page.locator('#source-name').getByText('내 사진').waitFor();
  const readPhotos = () =>
    page
      .locator('#board img')
      .evaluateAll((images) => images.map((img) => img.src));
  const photos = await readPhotos();
  assert.equal(new Set(photos).size, 3);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.locator('input[name=photo-0][value="2"]').check();
  await page.locator('#reason-0').fill(reasons[0]);
  await page.locator('#submit').click();
  await page.locator('input[name=photo-1][value="2"]').check();
  await page.locator('#reason-1').fill('   ');
  await page.locator('#submit').click();
  assert.ok(await page.locator('#comparison').isHidden());
  assert.equal(requests.length, 0);
  await page.locator('#reason-1').fill(reasons[1]);
  await page.route(
    '**/api/semantic',
    (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: '{"error":"테스트 모델 중단"}',
      }),
    { times: 1 },
  );
  await page.locator('#submit').click();
  await page.getByText('테스트 모델 중단').waitFor();
  const savedUrl = page.url();
  await page.reload();
  await page.locator('#retry').waitFor();
  assert.deepEqual(await readPhotos(), photos);
  assert.equal(await page.locator('#results h4').count(), 2);
  assert.equal(
    await page
      .locator('#results p')
      .allTextContents()
      .then((a) => a.join('|')),
    reasons.join('|'),
  );
  await page.locator('#retry').click();
  await page
    .getByText('두 표현의 비교 결과를 이 브라우저에 저장했습니다.')
    .waitFor({ timeout: 760000 });
  const text = await page.locator('#results').innerText();
  assert.equal(await page.locator('#results article').count(), 2);
  for (const card of await page.locator('#results article').all()) {
    assert.match(await card.innerText(), /내 선택 · 사진 2/);
    assert.match(await card.innerText(), /AI 선택 · 사진 [1-3]/);
    assert.ok((await card.locator('p').nth(1).innerText()).trim());
  }
  assert.equal(requests.length, 2);
  for (const req of requests) {
    assert.equal(req.path, '/api/semantic');
    assert.deepEqual(Object.keys(req.body), ['sheet']);
    assert.match(req.body.sheet, /^\/9j\//);
  }
  // A fresh browser process must reopen the exact comparison without more inference.
  await context.close();
  page = await launch();
  await page.goto(origin + '/semantic');
  await page.locator('#results article').first().waitFor();
  assert.equal(await page.locator('#results').innerText(), text);
  assert.deepEqual(await readPhotos(), photos);
  await page.getByRole('link', { name: '새 비교 시작' }).click();
  await page.locator('#judgment').waitFor();
  await page
    .locator('#archive')
    .selectOption(new URL(savedUrl).searchParams.get('run'));
  await page.locator('#results article').first().waitFor();
  assert.equal(await page.locator('#results').innerText(), text);
  assert.equal(requests.length, 2);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log(
    'PASS three photos, independent blind choices, local inference, retry and browser restart.',
  );
} finally {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
}
