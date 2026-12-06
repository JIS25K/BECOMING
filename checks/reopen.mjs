// Run against a running local Lab with its vision model installed.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const origin = 'http://127.0.0.1:4173';
const directory = await mkdtemp(join(tmpdir(), 'becoming-reopen-'));
let context,
  page,
  calls = 0;
async function launch() {
  context = await chromium.launchPersistentContext(directory, {
    channel: 'chrome',
    headless: true,
  });
  page = context.pages()[0];
  context.on('request', (req) => {
    if (new URL(req.url()).pathname === '/api/analyze') calls++;
  });
  await page.goto(origin + '/lab');
  await page.waitForFunction(
    () => !document.querySelector('#saved-runs').disabled,
  );
}
async function sample() {
  return page.evaluate(() => ({
    photos: Array.from(document.querySelectorAll('#gallery img'), (img) => [
      img.alt,
      img.src,
    ]),
    a: document.querySelector('#direct').textContent,
    b: document.querySelector('#structured').textContent,
    evidence: document.querySelector('#observed').textContent,
    profile: document.querySelector('#changes').textContent,
    evaluation: document.querySelector('#blind-message').textContent,
    id: document.querySelector('#saved-runs').value,
  }));
}
async function analyze() {
  await page.locator('#run').click();
  await page
    .getByText('이 브라우저에 저장했습니다.', { exact: true })
    .waitFor({ timeout: 300000 });
}
try {
  await launch();
  await page
    .locator('#files')
    .setInputFiles([
      'public/examples/look-1.webp',
      'public/examples/look-3.webp',
    ]);
  await analyze();
  const compare = page.locator('#blind-options');
  assert.ok(await compare.isVisible());
  assert.ok(await page.locator('#named-results').isHidden());
  assert.ok(await page.locator('#profile').isHidden());
  assert.ok(await page.locator('#observations').isHidden());
  const text = await compare.innerText();
  const runId = await page.locator('#saved-runs').inputValue();
  await page.reload();
  await compare.waitFor();
  assert.equal(await compare.innerText(), text);
  assert.equal(calls, 1);
  const reason = '검증용 선택 이유';
  const traffic = [];
  const onRequest = (request) => traffic.push(request.url());
  page.on('request', onRequest);
  await page.getByRole('radio', { name: '설명 2' }).check();
  await page.locator('#blind-reason').fill('  ');
  await page.getByRole('button', { name: '평가 저장' }).click();
  assert.ok(await compare.isVisible());
  await page.locator('#blind-reason').fill(reason);
  await page.getByRole('button', { name: '평가 저장' }).click();
  await page
    .getByText('평가를 이 실험에 저장했습니다.', { exact: true })
    .waitFor();
  page.off('request', onRequest);
  assert.deepEqual(traffic, []);
  assert.ok(await page.locator('#named-results').isVisible());
  assert.match(await page.locator('#blind-message').innerText(), /설명 2/);
  const evaluation = await page.evaluate(async (id) => {
    const { readExperiment } = await import('/experiments.js');
    return (await readExperiment(id)).meta.evaluation;
  }, runId);
  assert.equal(evaluation.reason, reason);
  assert.equal(evaluation.method, evaluation.order[1]);
  assert.equal(evaluation.priorExposure, 'masked');
  await page.locator('.choice').first().click();
  await page.getByText('선택을 저장했습니다.', { exact: true }).waitFor();
  const provenance = await page.evaluate(async () => {
    const { readExperiment } = await import('/experiments.js');
    const record = await readExperiment(
      document.querySelector('#saved-runs').value,
    );
    return [
      record.schemaVersion,
      record.result.modelDigest,
      record.result.promptVersion,
    ];
  });
  assert.equal(provenance[0], 1);
  assert.ok(provenance[1] && provenance[2]);
  const saved = await sample();
  assert.ok(saved.id && saved.a && saved.b && saved.photos.length === 2);
  await page.reload();
  await page.getByText('저장된 실험을 열었습니다.', { exact: true }).waitFor();
  assert.deepEqual(await sample(), saved);
  assert.equal(calls, 1);
  await context.close();
  await launch();
  await page.getByText('저장된 실험을 열었습니다.', { exact: true }).waitFor();
  assert.deepEqual(await sample(), saved);
  assert.equal(calls, 1);
  await analyze();
  const other = await sample();
  assert.notEqual(other.id, saved.id);
  assert.ok(await page.locator('#blind-options').isVisible());
  assert.equal(other.evaluation, '');
  await page
    .getByRole('button', { name: '평가 건너뛰고 상세 결과 보기' })
    .click();
  await page.locator('#return-blind').waitFor();
  assert.ok(await page.locator('#named-results').isVisible());
  await page.locator('#return-blind').click();
  await page.getByRole('radio', { name: '설명 1' }).check();
  await page.locator('#blind-reason').fill('상세 확인 후 테스트');
  await page.getByRole('button', { name: '평가 저장' }).click();
  await page
    .getByText('평가를 이 실험에 저장했습니다.', { exact: true })
    .waitFor();
  assert.equal(
    await page.evaluate(
      async (id) =>
        (await (await import('/experiments.js')).readExperiment(id)).meta
          .evaluation.priorExposure,
      other.id,
    ),
    'revealed',
  );
  await page.locator('#saved-runs').selectOption(saved.id);
  await page.getByText('저장된 실험을 열었습니다.', { exact: true }).waitFor();
  assert.deepEqual(await sample(), saved);
  assert.equal(calls, 2);
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#delete-run').click();
  await page.getByText('실험을 삭제했습니다.', { exact: true }).waitFor();
  assert.deepEqual(
    await page
      .locator('#saved-runs option')
      .evaluateAll((opts) => opts.map((o) => o.value)),
    ['', other.id],
  );
  console.log(
    'PASS masked comparison, local-only submission, saved reason and source mapping, browser restart, prior exposure, run isolation and deletion.',
  );
} finally {
  await context?.close();
  await rm(directory, { recursive: true, force: true });
}
