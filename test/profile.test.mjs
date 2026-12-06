import test from 'node:test';
import assert from 'node:assert/strict';
import {
  axes,
  unknown,
  nextQuestion,
  patterns,
  profile,
} from '../public/profile.js';

const row = (id, fit, palette = 0) => ({
  id,
  fit: axes.fit.values[fit],
  palette: axes.palette.values[palette],
  detail: axes.detail.values[0],
  texture: unknown,
});
const rows = [row(1, 0), row(2, 1), row(3, 0, 1)];

test('comparison isolates a visible difference and links the evidence to the source photos', () => {
  const q = nextQuestion(rows, []);
  assert.deepEqual(q.pair, [1, 2]);
  assert.equal(q.axis, 'fit');
  assert.deepEqual(
    patterns(rows).find((item) => item.value === axes.fit.values[0]).ids,
    [1, 3],
  );
});
test('either choice produces a distinct profile while preserving the base observations', () => {
  const q = nextQuestion(rows, []),
    baseline = profile(rows, []);
  assert.equal(profile(rows, [{ ...q, choice: 1 }]).lead, axes.fit.values[0]);
  assert.equal(profile(rows, [{ ...q, choice: 2 }]).lead, axes.fit.values[1]);
  assert.deepEqual(profile(rows, []), baseline);
  assert.equal(nextQuestion(rows, [{ ...q, choice: 2 }]).axis, 'palette');
});
test('rejecting both does not confirm either trait and does not repeat the question', () => {
  const q = nextQuestion(rows, []),
    a = { ...q, choice: null };
  assert.equal(profile(rows, [a]).checks[0].value, null);
  assert.ok(!profile(rows, [a]).remaining.some((item) => item.axis === q.axis));
  assert.notDeepEqual(nextQuestion(rows, [a])?.pair, q.pair);
});
test('indistinguishable images allow a photo preference without assigning an attribute', () => {
  const set = [row(1, 0), row(2, 0)];
  const q = nextQuestion(set, []);
  assert.equal(q.axis, null);
  assert.equal(profile(set, [{ ...q, choice: 2 }]).checks[0].value, null);
  assert.equal(nextQuestion(set, [{ ...q, choice: 2 }]), null);
});
