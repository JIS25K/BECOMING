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

test('OpenAI uses a server-side key, stateless Responses and the same starting board for both methods', async () => {
  const credentials = { OPENAI_API_KEY: 'unit-test-only' };
  const model = discoveryConfig(credentials).openai.model;
  assert.deepEqual(discoveryConfig(credentials).openai, { model, ready: true });
  assert.ok(!discoveryConfig({}).openai.ready);
  const inputs = [];
  for (const job of ['direct', 'discovery']) {
    const result = await runDiscovery(
      { ...full, job, model, provider: 'openai' },
      {
        env: credentials,
        signal: new AbortController().signal,
        request: async (url, opts) => {
          assert.equal(url, 'https://api.openai.com/v1/responses');
          assert.equal(opts.headers.Authorization, 'Bearer unit-test-only');
          const payload = JSON.parse(opts.body);
          assert.equal(payload.model, model);
          assert.equal(payload.store, false);
          assert.equal(payload.text.format.strict, true);
          assert.equal(payload.text.format.schema.additionalProperties, false);
          assert.ok(!JSON.stringify(payload).includes('unit-test-only'));
          const [text, image] = payload.input[0].content;
          assert.equal(
            image.image_url,
            'data:image/jpeg;base64,' + first.board,
          );
          assert.deepEqual(JSON.parse(text.text.split('\n').at(-1)), {
            context: first.context,
          });
          return Response.json({
            status: 'completed',
            model: 'served-snapshot',
            usage: { input_tokens: 10, output_tokens: 5 },
            output: [
              { type: 'reasoning', summary: [] },
              {
                type: 'message',
                content: [
                  {
                    type: 'output_text',
                    text: JSON.stringify(job === 'direct' ? plan : h),
                  },
                ],
              },
            ],
          });
        },
      },
    );
    assert.equal(result.model, 'served-snapshot');
    assert.equal(result.usage.input_tokens, 10);
    inputs.push(result.inputHash);
  }
  assert.equal(inputs[0], inputs[1]);
});
test('OpenAI refuses a missing key, stale consent, quota errors and partial outputs', async () => {
  const input = {
    ...first,
    provider: 'openai',
    model: discoveryConfig({}).openai.model,
  };
  const options = {
    env: { OPENAI_API_KEY: 'unit-test-only' },
    signal: new AbortController().signal,
  };
  await assert.rejects(
    runDiscovery(input, {
      ...options,
      env: {},
      request: () => assert.fail('unexpected transport'),
    }),
    { status: 503 },
  );
  await assert.rejects(
    runDiscovery(
      { ...input, rights: false },
      { ...options, request: () => assert.fail('unexpected transport') },
    ),
    { status: 403 },
  );
  await assert.rejects(
    runDiscovery(input, {
      ...options,
      request: async () =>
        Response.json(
          { error: { code: 'insufficient_quota' } },
          { status: 429 },
        ),
    }),
    /크레딧/,
  );
  await assert.rejects(
    runDiscovery(input, {
      ...options,
      request: async () => Response.json({ status: 'incomplete' }),
    }),
    /완료되지/,
  );
  await assert.rejects(
    runDiscovery(input, {
      ...options,
      request: async () =>
        Response.json({
          status: 'completed',
          output: [
            {
              type: 'message',
              content: [{ type: 'refusal', refusal: 'refusal' }],
            },
          ],
        }),
    }),
    { status: 502 },
  );
});
