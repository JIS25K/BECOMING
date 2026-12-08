import { conflictQuestion, sceneQuestion, type Clarification } from './clarification.ts'
// Adapters describe what happened. Only a deliberate statement carries a claim.
export type Claim = {
  text: string
  subject: string
  stance: 'want' | 'avoid' | 'describe'
  intents: string[]
  context: string
}
export type Evidence = {
  id: string
  kind: string
  source: string
  text: string
  created_at: string
  asset_id?: string
  reference_id?: string
  claim?: Claim
  supersedes?: string
  retired?: boolean
  rejects?: string
  parents?: string[]
  skip?: boolean
  deferred_for?: Objective
  inconclusive_for?: Objective
  reading_after?: string
  reading_at?: string
  answer?: {
    prompt: string
    basis: string[]
    mode?: Clarification['kind']
    choice?: string
    selected_id?: string
  }
  replaces?: string[]
  link_to?: string
  reading?: Reading
  source_event_id?: string
  vision_consent?: boolean
}
export type Reading = { ref: string; detail: string; impression: string; uncertainty: string }
export type Objective = 'discover' | 'view' | 'admire' | 'self_goal'
export const objectives = ['discover', 'view', 'admire', 'self_goal']
const norm = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
const labels = {
  discover: '내가 끌리는 방향',
  view: '감상하고 싶은 분위기',
  admire: '동경하는 분위기',
  self_goal: '직접 해보고 싶은 방향',
}

// A bare admission of uncertainty supplies no aesthetic criterion. Keep the
// original words so a later explanation can refine them.
export function unresolved(text: string) {
  return /^(?:아직\s*)?(?:(?:잘\s*)?모르(?:겠(?:어(?:요)?|습니다)?|는 중|겠다)|글쎄(?:요)?|미정|딱히 없(?:어(?:요)?|다)|모름|모른다|잘 모르겠음|i (?:do not|don't) know|unsure)[.!?…\s]*$/iu.test(
    text.trim(),
  )
}
// Only extract polarity when the complete utterance has an explicit preference
// ending. More complex expressions retain the original wording and context.
export function directClaim(text: string, context = ''): Claim {
  const match =
    /^([^.!?。]+?)(?:이|가|은|는|을|를)\s*(좋아(?:요|해요|한다)|싫(?:어(?:요)?|다)|피하고 싶(?:어요|다))[.!。\s]*$/u.exec(
      text,
    )
  return {
    text,
    context,
    subject: match?.[1].trim() || text,
    intents: [],
    stance: match ? (match[2].startsWith('좋') ? 'want' : 'avoid') : 'describe',
  }
}

export function interpretStatement(text: string, context = ''): Claim | undefined {
  const claim = directClaim(text, context)
  if (unresolved(text) || claim.stance !== 'describe') return claim
  // Unstructured notes can report an event or quote someone else. Accept
  // explicit first-person preference language, otherwise leave the meaning open.
  if (/[?？]|(?:모르겠|인지 모르|좋아할까|좋아하나|싶다고|라고 (?:했|말)|[“”"])/u.test(text))
    return undefined
  if (
    /(?:좋아해요|좋아한다|끌(?:려요|린다)|마음에 (?:들어요|든다)|원(?:해요|한다)|싫(?:어요|다)|(?:고|기) 싶(?:어요|다|습니다)|내(?:가 원하는| 추구미는)|제 추구미는)/u.test(
      text,
    )
  )
    return claim
  return undefined
}

export function statedIntents(claim: Claim) {
  if (claim.intents.length || claim.stance === 'avoid') return claim.intents
  if (
    /(?:입고|하고|살고|꾸미고|시도해\s*보고|해\s*보고|적용하고)\s*싶(?:어요|다|습니다|어)?(?:[.!\s]|$)/u.test(
      claim.text,
    ) &&
    !/(?:그는|그녀는|["“”]|싶(?:다고|지만.*않))/u.test(claim.text)
  )
    return ['self_goal']
  return []
}

export function discover(events: Evidence[], objective: Objective = 'discover') {
  const replaced = new Set(
    events.flatMap((e) => [...(e.replaces || []), ...(e.supersedes ? [e.supersedes] : [])]),
  )
  const active = events.filter((e) => !e.retired && !replaced.has(e.id))
  const rejected = new Set(active.map((e) => e.rejects).filter(Boolean))
  const claims = active.filter((e) => e.claim && !unresolved(e.claim.text))
  const relevant = claims.filter(
    (e) => objective === 'discover' || statedIntents(e.claim!).includes(objective),
  )
  const conflicts = new Set<string>()
  const alternatives = new Map<string, Evidence[]>()
  const groups = new Map<string, Evidence[]>()
  for (const e of relevant) {
    const c = e.claim!
    const key = JSON.stringify([norm(c.subject), norm(c.context)])
    const prior = groups.get(key) || []
    for (const p of prior) {
      const other = p.claim!
      const overlapping =
        !c.intents.length ||
        !other.intents.length ||
        c.intents.some((i) => other.intents.includes(i))
      if (
        other.stance !== 'describe' &&
        c.stance !== 'describe' &&
        other.stance !== c.stance &&
        overlapping
      ) {
        conflicts.add(p.id)
        conflicts.add(e.id)
        alternatives.set(p.id, [...(alternatives.get(p.id) || []), e])
        alternatives.set(e.id, [...(alternatives.get(e.id) || []), p])
      }
    }
    prior.push(e)
    groups.set(key, prior)
  }
  const confirmed = claims.filter((e) => !conflicts.has(e.id))
  const material = active.filter(
    (e) => !e.rejects && !e.link_to && !e.skip && !e.claim && e.inconclusive_for !== objective,
  )
  const undecided = active.filter((e) => e.claim && unresolved(e.claim.text))
  const identified = material.filter((e) => e.asset_id || e.reference_id || e.text.trim())
  const support = relevant.filter((e) => !conflicts.has(e.id)).map((e) => e.id)
  let state: 'sufficient' | 'partial' | 'insufficient' = 'insufficient'
  let kind: 'present' | 'ask' | 'wait' | 'seek_reference' = 'seek_reference'
  let why = '아직 어떤 장면에 끌리는지 알 수 없어요.'
  let prompt = '장면을 둘러보거나 마음에 남은 느낌을 적어 주세요.'
  let missing = '관심을 두는 대상이나 본인이 밝힌 기준'
  if (conflicts.size) {
    state = 'partial'
    kind = 'ask'
    const subject = relevant.find((e) => conflicts.has(e.id))!.claim!.subject
    why = '같은 맥락에 간직하고 싶은 뜻과 피하고 싶은 뜻이 함께 있어요.'
    prompt = '‘' + subject + '’에 대한 생각은 어느 상황에서 달라지나요?'
    missing = '상반된 뜻이 각각 적용되는 장면 또는 교정'
  } else if (support.length) {
    state = 'sufficient'
    kind = 'present'
    why = '직접 밝힌 표현에서 ' + labels[objective] + '을 확인했어요.'
    prompt = ''
    missing = ''
  } else if (identified.length || claims.length) {
    state = 'partial'
    kind = 'ask'
    why = '무엇을 보았는지와 그 장면을 간직한 이유는 다를 수 있어요.'
    missing =
      objective === 'discover' ? '끌린 부분과 그 이유' : labels[objective] + '에 대한 본인의 뜻'
    prompt =
      objective === 'self_goal' ? '직접 해보고 싶은 부분이 있나요?' : '어떤 부분이 마음에 남았나요?'
  } else if (undecided.length) {
    kind = 'wait'
    why = '아직 뜻을 정하기 어렵다고 밝혔어요. 그 표현을 그대로 남겨요.'
    missing = '어떤 장면이나 부분에 끌리는지'
    prompt = ''
  } else if (material.length) {
    why = '행동 기록만으로는 어떤 대상에 관심을 두었는지 알기 어려워요.'
  }
  const lastDeliberate = active.findLast(
    (e) =>
      e.claim ||
      e.link_to ||
      e.inconclusive_for === objective ||
      (e.skip && (!e.deferred_for || e.deferred_for === objective)),
  )
  const connections = new Map<string, { claim_id: string; scene_id: string }>()
  const sceneIds = new Set(active.filter((e) => e.asset_id || e.reference_id).map((e) => e.id))
  function connect(claim_id: string, scene_id: string) {
    if (sceneIds.has(scene_id)) connections.set(claim_id + '|' + scene_id, { claim_id, scene_id })
  }
  for (const e of confirmed) {
    if (e.answer?.mode === 'impressions' && e.answer.selected_id)
      connect(e.id, e.answer.selected_id)
    else if (e.answer?.mode === 'light' && e.answer.choice) connect(e.id, e.id)
    else for (const id of e.parents || []) connect(e.id, id)
  }
  for (const e of active)
    if (e.link_to && confirmed.some((c) => c.id === e.link_to))
      for (const id of e.parents || []) connect(e.link_to, id)
  const linked = new Set([...connections.values()].map((c) => c.scene_id))
  const hasUnexplained = identified.some((e) => !linked.has(e.id))
  const unknowns = missing ? [missing] : []
  if (state === 'sufficient' && hasUnexplained)
    unknowns.push('별도로 남긴 장면 중 어느 부분이 이 표현과 이어지는지')
  let clarification: Clarification | undefined
  if (kind === 'ask' && conflicts.size) {
    const focus = relevant.find((e) => conflicts.has(e.id))!
    clarification = conflictQuestion(focus, alternatives.get(focus.id)!)
  } else if (kind === 'ask' || kind === 'present') {
    const scene = identified.findLast((e) => (e.asset_id || e.reference_id) && !linked.has(e.id))
    if (scene && objective !== 'self_goal' && objective !== 'admire') {
      clarification = sceneQuestion(
        scene,
        relevant.filter((e) => !conflicts.has(e.id)),
        identified.filter((e) => e.reading && !rejected.has(e.id)),
      )
    }
  }
  const previousQuestion = lastDeliberate?.answer
  const basis = clarification?.basis || (support.length ? support : identified.map((e) => e.id))
  const sameQuestion =
    !previousQuestion ||
    (previousQuestion.mode === clarification?.kind &&
      basis.length === previousQuestion.basis.length &&
      basis.every((id) => previousQuestion.basis.includes(id)))
  const skipped =
    lastDeliberate?.skip || (lastDeliberate?.claim && unresolved(lastDeliberate.claim.text))
  if (sameQuestion && (skipped || lastDeliberate?.inconclusive_for === objective)) {
    clarification = undefined
    if (kind !== 'present') {
      kind = 'wait'
      prompt = ''
      why = skipped
        ? '여기까지 남기기로 했어요. 새로운 뜻을 적으면 다시 살펴볼 수 있어요.'
        : '남긴 답으로는 뜻이 갈리는 지점을 가리기 어려워요. 지금까지의 단서로 보관할 수 있어요.'
    }
  }
  const assessment = {
    state,
    for: objective,
    reason: why,
    supports: support.length
      ? support
      : identified.map((e) => e.id).filter((id) => !conflicts.has(id)),
    conflicts: [...conflicts],
    unknowns,
    needed_evidence: missing ? [missing] : [],
  }
  return {
    assessment,
    next: { kind, why, prompt, clarification },
    connections: [...connections.values()],
    undecided: undecided.map((e) => e.id),
    confirmed: confirmed.map((e) => e.id),
    readings: active.flatMap((e) => (e.reading && !rejected.has(e.id) ? [e.reading] : [])),
  }
}
