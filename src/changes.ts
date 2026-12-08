import { discover, statedIntents, type Evidence, type Objective } from './discovery.ts'
import type { Board } from './store.ts'

const states = {
  sufficient: '근거가 충분해요',
  partial: '일부 근거가 있어요',
  insufficient: '근거가 부족해요',
}
const actions = {
  present: '확인한 방향 제시',
  ask: '추가 질문',
  wait: '판단 보류',
  seek_reference: '단서 탐색',
}
const meanings: Record<string, string> = { view: '감상', admire: '동경', self_goal: '실현 의도' }
function meaning(e: Evidence) {
  const c = e.claim!
  return [
    c.text,
    c.stance === 'avoid' ? '피하고 싶은 느낌' : c.stance === 'want' ? '간직하고 싶은 느낌' : '',
    ...statedIntents(c).map((i) => meanings[i] || i),
    c.context,
  ]
    .filter(Boolean)
    .join(' · ')
}
function facts(events: Evidence[], objective: Objective, r = discover(events, objective)) {
  const byId = new Map(events.map((e) => [e.id, e]))
  const scenes = new Map(
    events.filter((e) => e.asset_id || e.reference_id).map((e, i) => [e.id, '장면 ' + (i + 1)]),
  )
  const connections =
    r.connections ??
    r.confirmed.flatMap((id) =>
      (byId.get(id)?.parents || [])
        .filter((parent) => scenes.has(parent))
        .map((scene_id) => ({ claim_id: id, scene_id })),
    )
  return {
    '근거 충족도': [states[r.assessment.state]],
    '확인한 뜻': r.confirmed.map((id) => meaning(byId.get(id)!)),
    '뜻이 갈리는 표현': r.assessment.conflicts.map((id) => meaning(byId.get(id)!)),
    '사진에서 읽은 인상': r.readings.map((v) =>
      [scenes.get(v.ref), v.detail, v.impression, v.uncertainty].filter(Boolean).join(' · '),
    ),
    '장면과 연결한 뜻': connections.map((c) =>
      [scenes.get(c.scene_id), meaning(byId.get(c.claim_id)!)].join(' · '),
    ),
    '미정으로 남은 점': r.assessment.unknowns,
    '다음 판단': [actions[r.next.kind]],
    '확인할 질문': [
      r.next.clarification?.prompt || (r.next.kind === 'ask' ? r.next.prompt : ''),
    ].filter(Boolean),
  }
}
type Facts = ReturnType<typeof facts>
function differences(before: Facts, after: Facts) {
  return (Object.keys(before) as (keyof Facts)[]).flatMap((label) => {
    const from = new Set<string>(before[label]),
      to = new Set<string>(after[label])
    const removed = [...from].filter((v) => !to.has(v)),
      added = [...to].filter((v) => !from.has(v))
    return removed.length || added.length ? [{ label, before: removed, after: added }] : []
  })
}
function cause(e: Evidence, reading: boolean) {
  if (reading) return '사진 해석 도착'
  if (e.answer?.choice) return '비교에서 선택한 뜻'
  if (e.supersedes) return '사용자가 고친 표현'
  if (e.rejects) return '사진 해석 제외'
  if (e.skip) return '질문 건너뛰기'
  if (e.answer) return '질문에 남긴 답'
  if (e.asset_id) return '사진 추가'
  if (e.reference_id) return '레퍼런스 선택'
  return e.claim ? '직접 밝힌 뜻' : '단서 추가'
}

export function compareBoard(
  previous: Board | null,
  events: Evidence[],
  objective: Objective,
  savedResult?: ReturnType<typeof discover>,
  legacy = false,
) {
  const working = new Map((previous?.events || []).map((e) => [e.id, { ...e }]))
  const current = new Map(events.map((e) => [e.id, e]))
  const additions = events.filter((e) => !working.has(e.id))
  const revised = new Set(additions.map((e) => e.supersedes))
  const readings = new Map<string, Evidence[]>()
  for (const e of events) {
    if (!e.reading || working.get(e.id)?.reading) continue
    // New boards record the last event visible when vision completed. Older
    // snapshots contain the result but lack its exact arrival order.
    const anchor = e.reading_after || e.id
    const key = working.has(anchor) || !current.has(anchor) ? '' : anchor
    readings.set(key, [...(readings.get(key) || []), e])
  }
  let last = facts([...working.values()], objective)
  const initial =
    previous?.objective === objective ? facts(previous.events, objective, previous.result) : last
  const net = differences(initial, facts(events, objective, savedResult))
  const entries: {
    event_id: string
    title: string
    text: string
    question?: string
    asset_id?: string
    reference_id?: string
    at: string
    changes: ReturnType<typeof differences>
  }[] = []
  function record(e: Evidence, read: boolean) {
    const next = facts([...working.values()], objective)
    const media =
      e.asset_id || e.reference_id
        ? e
        : e.parents
            ?.map((id) => current.get(id))
            .find((parent) => parent?.asset_id || parent?.reference_id)
    entries.push({
      event_id: e.id,
      title: cause(e, read),
      text: read ? '' : e.answer?.choice || e.text,
      question: e.answer?.prompt,
      asset_id: media?.asset_id,
      reference_id: media?.reference_id,
      at: read ? e.reading_at || e.created_at : e.created_at,
      changes: differences(last, next),
    })
    last = next
  }
  function applyReadings(anchor: string) {
    for (const e of readings.get(anchor) || []) {
      const target = working.get(e.id)
      if (!target) continue
      target.reading = e.reading
      record(e, true)
    }
  }
  const report = { from: previous?.number ?? null, objective, changes: net, entries, legacy }
  // First-sprint boards saved their conclusions, but not the question issued
  // to the user. Show the actual net difference without inventing that exchange.
  if (legacy) return report
  applyReadings('')
  for (const e of additions) {
    working.set(e.id, { ...e, reading: undefined, retired: e.retired && !revised.has(e.id) })
    if (e.supersedes && working.has(e.supersedes)) working.get(e.supersedes)!.retired = true
    record(e, false)
    applyReadings(e.id)
  }
  return report
}
