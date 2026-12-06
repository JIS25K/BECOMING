import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { developmentSnapshot, saveUpdate } from '../lib/development.mjs';

const update = {
  itemId: 'g1',
  version: 0,
  status: '검증 중',
  note: '첫 블라인드 평가를 시작했다.',
  url: '',
};
async function directory(t) {
  const dir = await mkdtemp(join(tmpdir(), 'becoming-progress-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
test('work status and gate decisions remain independent across fresh reads', async (t) => {
  const dir = await directory(t);
  const initial = await developmentSnapshot(dir, process.cwd());
  const gates = initial.records.filter((r) => r.group === 'gate');
  assert.ok(gates.length > 0 && gates.every((r) => r.status === '미검증'));
  assert.deepEqual(
    new Set(initial.developmentSteps.flatMap((step) => step.items)),
    new Set(initial.records.map((record) => record.id)),
  );
  await saveUpdate(dir, update);
  await saveUpdate(dir, {
    ...update,
    version: 1,
    status: '재검토',
    note: '아직 비교 데이터가 부족하다.',
  });
  const snapshot = await developmentSnapshot(dir, process.cwd());
  assert.equal(snapshot.history.length, 2);
  assert.equal(snapshot.history[0].previous, '검증 중');
  assert.equal(snapshot.records.find((r) => r.id === 'g1').status, '재검토');
  assert.deepEqual(
    snapshot.records.filter((r) => r.group === 'work'),
    initial.records.filter((r) => r.group === 'work'),
  );
});
test('simultaneous edits cannot overwrite a published decision', async (t) => {
  const dir = await directory(t);
  const attempts = await Promise.allSettled([
    saveUpdate(dir, update),
    saveUpdate(dir, update),
  ]);
  assert.equal(attempts.filter((a) => a.status === 'fulfilled').length, 1);
  assert.equal(
    attempts.find((a) => a.status === 'rejected').reason.status,
    409,
  );
});
test('invalid source links and mismatched task states never enter history', async (t) => {
  const dir = await directory(t);
  await assert.rejects(
    saveUpdate(dir, { ...update, url: 'javascript:alert(1)' }),
    { status: 400 },
  );
  await assert.rejects(saveUpdate(dir, { ...update, status: '구현 완료' }), {
    status: 400,
  });
  assert.equal(
    (await developmentSnapshot(dir, process.cwd())).history.length,
    0,
  );
});
