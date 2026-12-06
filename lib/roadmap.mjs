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
    status: '구현 완료',
    detail:
      '실험 ID로 입력 사진, 두 분석 결과, 모델 식별값·프롬프트 버전을 연결합니다. 선택 기록을 갱신해도 최초 분석은 유지됩니다.',
    source: 'public/experiments.js',
    sourceRef: 'main',
  },
  {
    id: 'dataset',
    title: '레퍼런스 데이터셋 관리',
    status: '구현 완료',
    detail:
      '완료한 실험을 이 브라우저에 자동 저장합니다. 예시 사진으로 새로고침·브라우저 재시작 뒤에도 사진, A/B 결과와 선택 기록이 동일하고 분석 호출이 늘지 않음을 확인했습니다.',
    source: 'checks/reopen.mjs',
    sourceRef: 'main',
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
    status: '구현 완료',
    detail:
      '저장한 실험에서 두 설명의 출처를 가리고 선택과 이유를 기록합니다. 실제 모델로 만든 실험을 Chrome에서 다시 열어 평가와 표시 순서가 유지되고 저장 시 네트워크 요청이 없음을 확인했습니다.',
    source: 'checks/reopen.mjs',
    sourceRef: 'main',
  },
  {
    id: 'participants',
    options: ['예정', '진행 중', '완료'],
    title: '실제 사용자 레퍼런스로 비교 실험',
    status: '예정',
    detail:
      '평가 도구는 준비됐습니다. 다음은 사용자가 직접 저장한 사진으로 실험하고 더 맞는 설명과 그 이유를 남기는 일입니다.',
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

// The first unfinished step is the current development priority.
export const developmentSteps = [
  {
    title: '같은 사진을 두 방식으로 분석하기',
    items: ['baseline', 'extraction'],
    action: '사진 묶음 전체의 인상과 사진별 색감·핏·질감을 나란히 보여 줍니다.',
    finish: '같은 사진으로 A와 B의 결과를 확인할 수 있다.',
  },
  {
    title: '실험을 저장하고 다시 열기',
    items: ['schema', 'dataset'],
    action:
      '사진 묶음, 분석 결과, 모델·프롬프트 버전을 하나의 실험 ID로 로컬에 저장합니다.',
    finish: '새로고침 후 같은 실험을 열면 사진과 두 분석 결과가 그대로 보인다.',
  },
  {
    title: '내 사진으로 첫 블라인드 평가 남기기',
    items: ['lab', 'participants'],
    action:
      '저장된 실험에서 설명 1과 2를 읽고 내 추구미에 가까운 쪽을 고른 뒤 이유를 적고 평가를 저장합니다.',
    finish: '같은 실험에 두 설명과 실제 사용자의 선택 이유가 함께 남는다.',
  },
  {
    title: '어떤 분석 방법을 유지할지 결정하기',
    items: ['hypotheses', 'decision', 'g1'],
    action:
      '두 설명에 대한 평가와 분석에 쓰지 않은 사진의 선택을 대조해 가설이 맞거나 빗나간 사례를 찾습니다.',
    finish:
      '범용 분석 대비 개선 여부와 채택 또는 수정할 방법에 대한 판단 근거가 있다.',
  },
  {
    title: '이미지 선택 질문의 효과 확인하기',
    items: ['g2'],
    action:
      '개인화 질문과 무작위 질문으로 같은 선호를 확인하는 데 필요한 질문 수를 비교합니다.',
    finish: '질문 수와 새 사진에 대한 선택 예측 결과를 비교할 수 있다.',
  },
  {
    title: '행동 신호의 추가 효과 확인하기',
    items: ['g3'],
    action:
      '동의한 사용자에게 이미지 단독 분석과 탐색 행동을 더한 분석을 비교합니다. 수집 가능성은 앞 단계와 병행해 시험할 수 있습니다.',
    finish: '행동 데이터를 더했을 때의 품질 차이를 설명할 수 있다.',
  },
  {
    title: '무료 발견 서비스로 시험하기',
    items: ['g4'],
    action:
      '레퍼런스를 제공한 사용자가 프로필 확인 뒤 무엇을 하는지 관찰합니다.',
    finish: '자발적 사진 제공과 결과 공유 또는 다음 행동이 관찰된다.',
  },
  {
    title: '맞춤 가이드의 지불 의사 확인하기',
    items: ['g5'],
    action:
      '전문가가 검토한 개인별 가이드를 제시하고 실제 결제와 실행을 확인합니다.',
    finish: '전문가 평가와 실제 유료 전환 기록이 있다.',
  },
  {
    title: '추천이 실제 행동으로 이어지는지 확인하기',
    items: ['g6'],
    action: '추천한 상품·콘텐츠·전문가와 사용자의 후속 행동을 연결합니다.',
    finish: '구매·예약·스타일링 중 발생한 행동을 추천과 연결해 확인할 수 있다.',
  },
];
export const releaseNote =
  '저장된 실험에서 분석 방식을 가리고 두 설명을 비교할 수 있습니다. 선택과 이유는 해당 실험에 로컬로 저장됩니다.';
