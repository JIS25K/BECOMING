export const references = [
  {
    id: 'ribbon-shadow',
    title: '그림자에 잠긴 곡선',
    image: '/references/shadow.webp',
    credit: 'BECOMING · AI 생성 예시',
    tags: ['빛', '그림자', '대비', '리본', '곡선'],
  },
  {
    id: 'ribbon-light',
    title: '빛을 머금은 결',
    image: '/references/light.webp',
    credit: 'BECOMING · AI 생성 예시',
    tags: ['빛', '여백', '부드러운', '리본', '곡선'],
  },
]
export function searchReferences(query: string) {
  const terms = query.trim().split(/\s+/).filter(Boolean)
  return references.filter(
    (r) => !terms.length || terms.some((t) => [r.title, ...r.tags].some((v) => v.includes(t))),
  )
}
