import type { Claim, Evidence } from './discovery.ts'
import { lightComparison } from './library.ts'

export type Choice = {
  id: string
  label: string
  claim?: Claim
  reference_id?: string
  preview_id?: string
  link_to?: string
  replaces?: string[]
}
export type Clarification = {
  kind: 'conflict' | 'light' | 'connection' | 'impressions'
  prompt: string
  reason: string
  basis: string[]
  choices: Choice[]
}

export function conflictQuestion(focus: Evidence, opposing: Evidence[]): Clarification {
  const group = [focus, ...opposing]
  const subject = focus.claim!.subject
  return {
    kind: 'conflict',
    basis: group.map((e) => e.id),
    prompt: '‘' + subject + '’에 대해 지금 남기고 싶은 뜻은 무엇인가요?',
    reason:
      '현재 뜻을 고르면 같은 상황에 남긴 다른 표현은 이전 해석으로 보관해요. 상황마다 다르면 해당 표현의 상황을 고쳐 주세요.',
    // An answer only settles the particular alternatives shown to the user.
    choices: group.map((e) => ({
      id: e.id,
      label: group.some((item) => item.id !== e.id && item.claim!.text === e.claim!.text)
        ? e.claim!.text +
          ' · ' +
          (e.claim!.stance === 'avoid' ? '피하고 싶은 느낌' : '간직하고 싶은 느낌')
        : e.claim!.text,
      claim: e.claim,
      replaces: group
        .filter((item) => item.id === e.id || item.claim!.stance !== e.claim!.stance)
        .map((item) => item.id),
    })),
  }
}

export function sceneQuestion(
  scene: Evidence,
  confirmed: Evidence[],
  readable: Evidence[],
): Clarification | undefined {
  const linked = confirmed.filter((e) => e.claim)
  if (linked.length) {
    return {
      kind: 'connection',
      basis: [scene.id],
      prompt: '이 장면에서도 이어지는 내 표현이 있나요?',
      reason: '선택한 표현에 이 장면을 근거로 연결해요. 다른 느낌이면 직접 적을 수 있어요.',
      choices: linked.map((e) => ({ id: e.id, label: e.claim!.text, link_to: e.id })),
    }
  }
  const impressions = new Map<string, Evidence>()
  for (const e of readable) {
    const phrase = e.reading?.impression.trim()
    if (phrase) impressions.set(phrase, e)
  }
  if (
    impressions.size > 1 &&
    readable.some((e) => e.id === scene.id && e.reading?.impression.trim())
  ) {
    return {
      kind: 'impressions',
      basis: [...impressions.values()].map((e) => e.id),
      prompt: '사진에서 다르게 읽힌 인상 중 지금 감상하고 싶은 느낌은 무엇인가요?',
      reason:
        '장면을 함께 보고 마음에 드는 인상을 골라 주세요. 여러 느낌이 함께 좋거나 해석이 다르면 내 말로 남길 수 있어요.',
      choices: [...impressions].map(([phrase, e]) => ({
        id: e.id,
        preview_id: e.id,
        label: phrase,
        claim: {
          text: phrase,
          subject: phrase,
          context: '내 사진 비교',
          stance: 'want',
          intents: ['view'],
        },
      })),
    }
  }
  const reading = readable.find((e) => e.id === scene.id)?.reading
  const subject = [
    scene.reference_id?.startsWith('ribbon-') ? '빛' : '',
    scene.text,
    reading ? reading.detail + ' ' + reading.impression : '',
  ].join(' ')
  const examples = lightComparison(subject)
  if (!examples.length) return
  return {
    kind: 'light',
    basis: [scene.id],
    prompt: '같은 리본을 담은 장면에서 어느 쪽의 빛에 더 끌리나요?',
    reason:
      '이 비교에서 감상하고 싶은 빛을 기록해요. 원래 장면에서 끌린 이유는 직접 덧붙일 수 있어요.',
    choices: examples.map((r) => {
      const text = '이 비교에서는 ‘' + r.title + '’의 빛에 더 끌려요.'
      return {
        id: r.id,
        label: r.title,
        reference_id: r.id,
        claim: {
          subject: '빛의 인상',
          text,
          context: '리본 장면 비교',
          stance: 'want',
          intents: ['view'],
        },
      }
    }),
  }
}
