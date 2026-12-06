import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runDiscovery,
  discoveryConfig,
  consentVersion,
} from '../lib/discovery.mjs';
const env = { GEMINI_API_KEY: 'test-placeholder', GEMINI_PAID_PROJECT: 'true' };
const model = discoveryConfig(env).gemini.model;
const first = {
  job: 'direct',
  provider: 'gemini',
  model,
  consent: consentVersion,
  rights: true,
  board: '/9j/AA==',
  context: { scene: '출근', look: '셔츠', limit: '5분' },
};
const plan = {
  meaning: '의미',
  action: '바꾸기',
  keep: '유지',
  observe: '관찰',
};
const h = { pair: 'P1 / P3' };
for (const n of [1, 2])
  for (const key of ['name', 'evidence', 'against', 'near', 'anchor'])
    h[key + n] = key === 'anchor' ? 'A' + n : key + n;
const full = {
  ...first,
  hypotheses: h,
  personal: { meaning: '개인', change: '변경', unknown: '확인' },
  feedback: {
    pair1: 'P1',
    pair2: 'P3',
    choice: 'P1',
    correction: '보는 것과 다름',
  },
  checkChoice: 'V2',
};
function call(input, output = plan, read = () => {}) {
  return runDiscovery(input, {
    env,
    signal: new AbortController().signal,
    localUrl: 'http://127.0.0.1:11434',
    localModel: 'fixture',
    request: async (url, opts) => {
      read(url, opts);
      const json = JSON.stringify(output);
      return Response.json(
        input.provider === 'local'
          ? { message: { content: json }, model: 'fixture' }
          : {
              modelVersion: 'served-revision',
              candidates: [
                {
                  content: {
                    parts: [{ thought: true, text: 'skip' }, { text: json }],
                  },
                },
              ],
            },
      );
    },
  });
}
test('operator billing and explicit per-provider consent gate remote inference', async () => {
  assert.ok(!discoveryConfig({ GEMINI_API_KEY: 'test' }).gemini.ready);
  assert.ok(
    !discoveryConfig({ ...env, GEMINI_MODEL: '../other' }).gemini.ready,
  );
  for (const patch of [
    { rights: false },
    { consent: 'old' },
    { model: 'another' },
  ])
    await assert.rejects(
      call({ ...first, ...patch }, plan, () => assert.fail('transport')),
      { status: 403 },
    );
  await assert.rejects(
    runDiscovery(first, { env: {}, request: () => assert.fail('transport') }),
    { status: 503 },
  );
});
test('initial comparisons share the image and all human inputs, omit later choices, and retain actual model', async () => {
  let payload;
  const one = await call(full, plan, (url, opts) => {
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    assert.equal(opts.headers['x-goog-api-key'], env.GEMINI_API_KEY);
    payload = JSON.parse(opts.body);
  });
  const two = await call({ ...full, job: 'discovery' }, h);
  assert.equal(one.inputHash, two.inputHash);
  assert.equal(one.model, 'served-revision');
  assert.deepEqual(one.output, plan);
  const parts = payload.contents[0].parts;
  assert.equal(parts[1].inlineData.data, first.board);
  assert.ok(!parts[0].text.includes('checkChoice'));
  assert.equal(payload.generationConfig.responseJsonSchema.type, 'object');
});
test('before and after predictions see only their frozen version, matched direct sees only human input', async () => {
  const cases = {
    before: ['hypotheses'],
    after: ['personal'],
    matched: ['feedback', 'checkChoice'],
    action: ['hypotheses', 'personal', 'feedback', 'checkChoice'],
  };
  for (const [job, allowed] of Object.entries(cases)) {
    await call(
      { ...full, job },
      ['before', 'after'].includes(job)
        ? { pick: '보류', reason: '불확실' }
        : plan,
      (_, opts) => {
        const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
        const actual = JSON.parse(prompt.split('\n').at(-1));
        assert.deepEqual(
          Object.keys(actual).sort(),
          ['context', ...allowed].sort(),
        );
      },
    );
  }
});
test('rejects invented outputs and selections, permits abstention, and keeps local model calls local', async () => {
  await assert.rejects(
    call({ ...first, job: 'discovery' }, { ...h, pair: 'P1 / P1' }),
    { status: 502 },
  );
  await call({ ...first, job: 'discovery' }, { ...h, pair: '보류' });
  await assert.rejects(
    call({
      ...full,
      job: 'matched',
      feedback: { ...full.feedback, choice: 'P4' },
    }),
    { status: 400 },
  );
  const result = await call(
    { ...first, provider: 'local', model: 'fixture' },
    plan,
    (url, opts) => {
      assert.equal(url, 'http://127.0.0.1:11434/api/chat');
      assert.ok(!opts.headers['x-goog-api-key']);
    },
  );
  assert.equal(result.model, 'fixture');
});
