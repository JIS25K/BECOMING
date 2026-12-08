import assert from 'node:assert/strict'
import test from 'node:test'
import { discover, type Evidence, type Claim } from '../src/discovery.ts'

const event = (id: string, extra: Partial<Evidence> = {}): Evidence => ({
  id,
  kind: 'behavior',
  source: 'test',
  text: '',
  created_at: '2026-12-08',
  ...extra,
})
const claim = (over: Partial<Claim> = {}): Claim => ({
  text: '옅은 빛을 간직하고 싶어요',
  subject: '옅은 빛',
  context: '',
  stance: 'want',
  intents: ['view'],
  ...over,
})
test('empty profile suggests discovery, weak repeated behavior never establishes a personal goal', () => {
  assert.equal(discover([]).next.kind, 'seek_reference')
  for (const size of [1, 3, 57, 400]) {
    const events = Array.from({ length: size }, (_, i) => event(String(i)))
    assert.equal(discover(events, 'self_goal').assessment.state, 'insufficient')
    assert.equal(
      discover(
        events.map((e) => ({ ...e, text: '룩북 열람' })),
        'self_goal',
      ).assessment.state,
      'partial',
    )
  }
})
test('explicit criterion is sufficient across carriers and stays scoped to its purpose', () => {
  for (const kind of ['statement', 'selected-content', 'new-adapter']) {
    const e = event('only', { kind, claim: claim() })
    assert.equal(discover([e], 'view').next.kind, 'present')
    assert.equal(discover([e], 'self_goal').next.kind, 'ask')
    assert.deepEqual(discover([e], 'view').assessment.supports, ['only'])
  }
  const free = event('free', {
    claim: claim({ text: '출근할 때 차분하게 입고 싶어요.', intents: [] }),
  })
  assert.equal(discover([free], 'self_goal').assessment.state, 'sufficient')
})
test('different contexts coexist, conflicting evidence stays open until explicitly corrected', () => {
  const a = event('a', { claim: claim() }),
    b = event('b', { claim: claim({ stance: 'avoid' }) })
  const result = discover([a, b])
  assert.deepEqual(result.assessment.conflicts, ['a', 'b'])
  assert.deepEqual(result.confirmed, [])
  assert.equal(
    discover([a, { ...b, claim: { ...b.claim!, context: '공연장' } }]).next.kind,
    'present',
  )
  const fixed = event('c', { claim: claim(), supersedes: 'b' })
  assert.deepEqual(discover([a, b, fixed]).confirmed, ['a', 'c'])
})
test('uncertainty and skipped questions stay unresolved, a later explicit meaning can resume', () => {
  const pic = event('p', { asset_id: 'photo' }),
    skip = event('s', { skip: true, deferred_for: 'discover' })
  for (const v of [
    [pic, skip],
    [pic, event('maybe', { claim: claim({ text: '아직 잘 모르겠어요' }) })],
  ]) {
    assert.equal(discover(v).next.kind, 'wait')
    assert.notEqual(discover(v).assessment.state, 'sufficient')
    assert.equal(discover([...v, event('new', { claim: claim() })]).next.kind, 'present')
  }
})

test('unstructured language distinguishes a neutral report from a criterion and a counterexample', async () => {
  const { interpretStatement } = await import('../src/discovery.ts')
  const input = (id: string, text: string) =>
    event(id, { kind: 'statement', text, claim: interpretStatement(text) })
  assert.equal(discover([input('n', '오늘 전시를 봤어요')]).next.kind, 'ask')
  const like = input('p', '강한 대비는 좋아요'),
    avoid = input('n', '강한 대비는 싫어요')
  assert.deepEqual(discover([like, avoid]).assessment.conflicts, ['p', 'n'])
  assert.equal(discover([input('q', '이 분위기를 좋아할까?')]).assessment.state, 'partial')
})

test('different photo impressions yield a grounded visual question independent of photo count', () => {
  const read = (id: string, impression: string) =>
    event(id, { asset_id: id, reading: { ref: id, detail: '장면', impression, uncertainty: '' } })
  const events = [
    read('a', '차분한 느낌'),
    read('b', '긴장감'),
    read('c', '긴장감'),
    read('d', '빠른 움직임'),
  ]
  const q = discover(events).next.clarification!
  assert.equal(q.kind, 'impressions')
  assert.deepEqual(
    q.choices.map((c) => c.label),
    ['차분한 느낌', '긴장감', '빠른 움직임'],
  )
  assert.ok(
    q.choices.every((c) =>
      events.some((e) => e.id === c.preview_id && e.reading!.impression === c.label),
    ),
  )
  assert.equal(discover([...events, event('skip', { skip: true })]).next.kind, 'wait')
})

test('compare first-sprint saved judgments and only show exchanges recorded at the time', async () => {
  const { compareBoard } = await import('../src/changes.ts')
  const earlier = [event('claim', { claim: claim() })],
    result = discover(earlier)
  const saved = {
    events: earlier,
    result,
    number: 1,
    saved_at: '2026-12-08',
    objective: 'discover' as const,
  }
  const later = [...earlier, event('photo', { asset_id: 'pic' })]
  const historic = JSON.parse(JSON.stringify(discover(later)))
  delete historic.connections
  delete historic.next.clarification
  const report = compareBoard(saved, later, 'discover', historic, true)
  assert.equal(report.legacy, true)
  assert.deepEqual(report.entries, [])
  assert.ok(report.changes.some((row) => row.label === '미정으로 남은 점'))
  assert.ok(!report.changes.some((row) => row.label === '확인할 질문'))
})
