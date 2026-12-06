import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../lib/vision.mjs';

// Keep the direct model input independent from the per-image observations.
test('uses the board for A and one photo at a time for B, with traceable IDs', async (t) => {
  const direct = {
    title: '톤온톤',
    summary: '회색 니트와 바지',
    uncertainty: '핏 선호는 미확인',
  };
  const observation = {
    note: '회색 니트',
    palette: 'neutral',
    fit: 'relaxed',
    detail: 'plain',
    texture: 'unclear',
  };
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init.body);
    const images = body.messages.at(-1).images;
    sent.push(images);
    return Response.json({
      message: {
        content: JSON.stringify(images[0] === 'board' ? direct : observation),
      },
    });
  });
  const events = [];
  await analyze(
    {
      url: 'http://localhost',
      model: 'test',
      signal: new AbortController().signal,
    },
    { sheet: 'board', images: ['first', 'second'] },
    (event) => events.push(event),
  );
  assert.deepEqual(sent, [['board'], ['first'], ['second']]);
  const done = events.at(-1);
  assert.equal(done.type, 'complete');
  assert.deepEqual(done.direct, direct);
  assert.deepEqual(
    done.rows.map((row) => row.id),
    [1, 2],
  );
  assert.equal(done.rows[0].fit, '유연하고 여유로운 핏');
  assert.equal(done.rows[1].texture, '판단 보류');
});

test('matches each fixed phrase independently on the identical three-photo board', async (t) => {
  const { matchPhrases } = await import('../lib/vision.mjs');
  const prompts = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const message = JSON.parse(init.body).messages.at(-1);
    assert.deepEqual(message.images, ['identical-board']);
    prompts.push(message.content);
    return Response.json({
      message: {
        content: JSON.stringify({
          position: prompts.length === 1 ? 'top-right' : 'bottom-left',
          reason: '재킷의 선이 또렷하다.',
        }),
      },
    });
  });
  const result = await matchPhrases(
    {
      url: 'http://localhost',
      model: 'test',
      modelDigest: 'digest',
      signal: new AbortController().signal,
    },
    'identical-board',
  );
  assert.deepEqual(
    result.choices.map((item) => [item.phrase, item.photo]),
    [
      ['단정하고 지적인', 2],
      ['단정하고 부드러운', 3],
    ],
  );
  assert.match(prompts[0], /단정하고 지적인/);
  assert.doesNotMatch(prompts[0], /단정하고 부드러운/);
  assert.match(prompts[1], /단정하고 부드러운/);
  assert.doesNotMatch(prompts[1], /단정하고 지적인/);
  assert.equal(result.modelDigest, 'digest');
});
