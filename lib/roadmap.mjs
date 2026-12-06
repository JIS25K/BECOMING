// Initial assessment of the first Lab revision. Later decisions live in the local journal.
export const baselineCommit = '1d8ec769e4afd0c417fb14d2ddc37487b71c2683';
export const repo = 'https://github.com/JIS25K/BECOMING';
export const statuses = {
  work: ['예정', '진행 중', '일부 구현', '완료', '구현 완료'],
  gate: ['미검증', '검증 중', '통과', '재검토'],
};

export const tasks = [
  {
    id: 'schema',
    title: '프로젝트 초기화와 공통 스키마',
    status: '일부 구현',
    detail:
      '로컬 서버와 사진별 속성 형식이 있습니다. 실험·프로필 버전을 함께 보관하는 공통 형식은 남아 있습니다.',
    source: 'lib/vision.mjs#L27',
  },
  {
    id: 'dataset',
    title: '레퍼런스 데이터셋 관리',
    status: '일부 구현',
    detail:
      '사진 2~20장을 불러오고 뺄 수 있습니다. 새로고침하면 지워져 같은 입력과 사용자 피드백을 다시 불러오는 기능이 필요합니다.',
    source: 'public/photos.js#L23',
  },
  {
    id: 'baseline',
    title: '사진 묶음 직접 분석 · A',
    status: '구현 완료',
    detail:
      '사진을 한 장의 보드로 만들어 로컬 비전 모델에 입력합니다. 스타일 이름, 전체 인상, 아직 알 수 없는 점을 받습니다.',
    source: 'lib/vision.mjs#L110',
  },
  {
    id: 'extraction',
    title: '사진별 미적 요소 추출 · B',
    status: '구현 완료',
    detail:
      '같은 모델에 사진을 한 장씩 보내 색감·실루엣·디테일·질감을 추출합니다. 관찰 기록에 사진 번호를 연결합니다.',
    source: 'test/vision.test.mjs',
  },
  {
    id: 'hypotheses',
    title: '패턴 분석과 추구미 가설',
    status: '일부 구현',
    detail:
      '반복되는 특징과 차이에서 초기 프로필을 만듭니다. 서로 경쟁하는 가설과 반례를 비교하고 추론의 정확도를 평가하는 작업이 남았습니다.',
    source: 'public/profile.js#L12',
  },
  {
    id: 'lab',
    title: 'Aesthetic Lab 실험 화면',
    status: '일부 구현',
    detail:
      '두 결과와 근거 사진, 선택 전후 프로필을 한 화면에서 비교합니다. 실험 간 결과를 저장하고 버전별로 비교하는 기능이 남았습니다.',
    source: 'public/app.js#L173',
  },
  {
    id: 'participants',
    options: ['예정', '진행 중', '완료'],
    title: '실제 사용자 레퍼런스로 비교 실험',
    status: '예정',
    detail:
      '예시 착장으로 동작을 확인했습니다. 사용자가 직접 저장한 사진에 대한 블라인드 평가와 미사용 사진 선택 결과는 아직 기록되지 않았습니다.',
  },
  {
    id: 'decision',
    options: ['예정', '진행 중', '완료'],
    title: '결과 평가와 다음 개발 결정',
    status: '예정',
    detail:
      '비교 결과와 실패 사례를 바탕으로 어떤 방법을 유지하거나 수정할지 결정하고 근거를 남깁니다.',
  },
].map((item) => ({
  options: ['예정', '진행 중', '일부 구현', '구현 완료'],
  ...item,
  group: 'work',
}));

export const gates = [
  {
    id: 'g1',
    title: '추구미 발견',
    criterion:
      '요소별 분석이 범용 모델의 직접 분석보다 개인의 추구미를 잘 설명하는가?',
    detail:
      '같은 입력으로 두 결과를 만드는 기능이 있습니다. 개인화 품질을 비교한 사용자 평가 결과는 아직 없습니다.',
    next: '같은 사용자의 사진으로 A와 B를 비교하세요. 분석 방식을 숨기고 어느 설명이 더 맞는지와 그 이유를 기록합니다.',
    source: 'test/vision.test.mjs',
  },
  {
    id: 'g2',
    title: '이미지 선택 질문',
    criterion: '무작위 질문보다 적은 질문으로 선호를 파악하는가?',
    detail:
      '사진 선택·둘 다 아님·되돌리기와 프로필 갱신은 작동합니다. 무작위 질문과의 비교 및 미사용 사진 예측은 남아 있습니다.',
    next: '개인화 질문과 무작위 질문의 횟수, 미사용 사진 선택 예측을 같은 조건에서 비교합니다.',
    source: 'test/profile.test.mjs',
  },
  {
    id: 'g3',
    title: '온스크린 AI',
    criterion:
      '허용된 사이트의 행동 신호가 이미지 단독 분석의 품질을 높이는가?',
    detail: '브라우저 확장과 행동 신호 수집은 계획 단계입니다.',
    next: '동의한 사용자를 대상으로 동일한 사진에 행동 신호를 추가했을 때의 차이를 측정합니다.',
  },
  {
    id: 'g4',
    title: '무료 발견 서비스',
    criterion:
      '사용자가 자발적으로 사진을 제공하고 프로필을 공유하거나 다음 행동으로 이어가는가?',
    detail:
      '현재는 로컬 실험실입니다. 무료 서비스의 유입·공유·후속 행동에 대한 측정 기록은 없습니다.',
    next: '자발적인 레퍼런스 제공과 결과 확인 뒤의 행동을 기록합니다.',
  },
  {
    id: 'g5',
    title: '개인화 컨설팅',
    criterion: '전문가 검토를 통과하고 실제 유료 전환이 발생하는가?',
    detail:
      '개인의 예산·생활 조건을 반영한 실현 가이드와 유료 실험은 계획 단계입니다.',
    next: '전문가가 검토한 맞춤 가이드를 제시하고 실제 결제와 실행을 확인합니다.',
  },
  {
    id: 'g6',
    title: '상품·콘텐츠·전문가 연결',
    criterion: '추천이 구매·예약 또는 실제 스타일링 행동으로 이어지는가?',
    detail: '추천 이후 구매·예약·스타일링까지 연결하는 기능은 계획 단계입니다.',
    next: '추천을 받은 사람이 무엇을 구매·예약하거나 실제로 시도했는지 확인합니다.',
  },
].map((item) => ({ ...item, group: 'gate', status: '미검증' }));
