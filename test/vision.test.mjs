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
