// Initial assessment of the first Lab revision. Later decisions live in the local journal.
export const baselineCommit = '1d8ec769e4afd0c417fb14d2ddc37487b71c2683';
export const repo = 'https://github.com/JIS25K/BECOMING';
export const statuses = {
  work: ['예정', '진행 중', '일부 구현', '완료', '구현 완료'],
  gate: ['미검증', '검증 중', '통과', '재검토'],
};

export const tasks = [
  {
    id: 'personal',
    title: 'Personal Discovery · 사진에서 실현 제안까지',
    status: '구현 완료',
    detail:
      '생성 예시의 실제 GPT-5.4 회차에서 7개 호출·평가 저장·복원을 확인했습니다. 동일 피드백의 직접 답변과 개인화 경로가 모두 소매 1~2cm를 제안했습니다. 개인화 경로는 밑단 변경도 추가했습니다.',
    source: 'checks/discovery.mjs',
    sourceRef: 'main',
  },
  {
    id: 'strongtrial',
    title: '동의받은 실제 레퍼런스로 강모델 비교',
    status: '예정',
    detail:
      '운영자가 유료 프로젝트를 확인하고 참여자가 처리에 동의한 회차에서 최초 답변·같은 피드백의 직접 답변·BECOMING을 비교합니다. 로컬 모델과 자동화 응답은 참여자 증거에서 제외합니다.',
    source: 'docs/v0.2/sprint-01.md',
    sourceRef: 'main',
  },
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
    title: '실험 사진과 분석 결과의 로컬 보관',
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
      '같은 사진 묶음에 대한 두 설명 중 사용자가 더 잘 맞는 쪽을 고르고, 결정에 영향을 준 시각적 단서를 적습니다.',
  },
  {
    id: 'semanticlab',
    title: 'Aesthetic Semantic Lab · 표현으로 사진 고르기',
    status: '구현 완료',
    detail:
      '같은 세 장에서 두 표현의 사진과 이유를 각각 저장하면, 로컬 모델이 같은 보드를 보고 고른 사진과 근거가 표시됩니다. 예시 착장으로 모델 재시도와 Chrome 재실행 뒤 결과 복원을 확인했습니다.',
    source: 'checks/semantic.mjs',
    sourceRef: 'main',
  },
  {
    id: 'semanticset',
    title: '미적 표현과 시각적 근거 사례 모으기',
    status: '예정',
    detail:
      '이용 권한을 확인한 사진에 표현 쌍, 사용자의 선택과 이유, AI가 선택한 사진과 근거를 연결합니다. 첫 비교를 마친 뒤 가까운 표현과 선택이 엇갈린 사례부터 추가합니다.',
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
    id: 'personalvalue',
    title: '개인 교정과 실현 제안의 효용',
    criterion:
      '새 사진에서 교정이 선택 예측을 개선하고, 추가 질문에 들인 수고만큼 실행안이 유용한가?',
    detail:
      '모델 호출·화면 구현과 별개로 강모델 및 실제 참여자 관측이 필요합니다.',
    next: '직접 답변과 발견 경로에서 선택 이유, 사용 부담, 실행 가능성, 실제 변경 후 인상을 따로 기록하세요.',
    source: 'docs/v0.2/sprint-01.md',
    sourceRef: 'main',
  },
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
    id: 'g7',
    title: '미적 표현과 사진의 연결',
    criterion:
      '표현의 일부를 바꾸면 AI는 사람이 주목한 시각적 차이를 짚어내는가?',
    detail:
      '같은 사진에서 사람과 AI의 선택이 표현에 따라 바뀌거나 유지되는지 살핍니다. 같은 사진을 골랐을 때도 각각 어떤 단서를 이유로 들었는지 비교합니다.',
    next: '가까운 표현 쌍과 강조하거나 피하고 싶은 조건이 섞인 문장에서 같은 비교를 반복합니다.',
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
    title: '사진에서 개인 실현 제안까지 연결하기',
    items: ['personal'],
    action:
      '세 앵커에서 열린 가설을 만들고, 추가 사진 선택과 교정 뒤 한 가지 변경안을 제시합니다.',
    finish:
      '같은 모델의 직접 답변·피드백을 맞춘 직접 답변·BECOMING 결과를 다시 열어 비교한다.',
  },
  {
    title: '강모델로 실제 참여자 한 회차 관찰하기',
    items: ['strongtrial'],
    action:
      '동의를 받은 사진과 실제 생활 제약으로 직접 AI와 BECOMING을 경험하고, 새 사진 선택과 제안 평가를 기록합니다.',
    finish:
      '한 회차에서 모델 버전, 사람의 교정, 결과와 사용 경험의 차이, 미시도 또는 실제 시도 상태가 남는다.',
  },
  {
    title: '반복되는 병목 하나를 골라 다시 시험하기',
    items: ['decision', 'personalvalue'],
    action:
      '같은 실패가 어디서 반복되는지 보고 후보 사진, 질문, 개인 해석, 실현 제약 중 하나를 바꿉니다.',
    finish:
      '독립 사례에서 재사용할 범용 능력과 독자 개발할 부분을 구분할 근거가 생긴다.',
  },
  {
    track: 'support',
    title: '같은 사진을 두 방식으로 분석하기',
    items: ['baseline', 'extraction'],
    action: '사진 묶음 전체의 인상과 사진별 색감·핏·질감을 나란히 보여 줍니다.',
    finish: '같은 사진으로 A와 B의 결과를 확인할 수 있다.',
  },
  {
    track: 'support',
    title: '실험을 저장하고 다시 열기',
    items: ['schema', 'dataset'],
    action:
      '사진 묶음, 분석 결과, 모델·프롬프트 버전을 하나의 실험 ID로 로컬에 저장합니다.',
    finish: '새로고침 후 같은 실험을 열면 사진과 두 분석 결과가 그대로 보인다.',
  },
  {
    track: 'support',
    title: '사진에 더 잘 맞는 설명 고르기',
    items: ['lab', 'participants'],
    action:
      '저장된 실험에서 설명 1과 2를 읽고 사진에 더 잘 맞는 쪽과 그 이유를 남깁니다. 이 평가는 사진에서 출발하는 첫 비교입니다.',
    finish: '같은 실험에 두 설명과 실제 사용자의 선택 이유가 함께 남는다.',
  },
  {
    track: 'support',
    title: '표현에 맞는 사진을 고르는 실험 만들기',
    items: ['semanticlab'],
    action:
      'Semantic Lab에서 같은 사진 세 장에 “단정하고 지적인”과 “단정하고 부드러운”을 적용합니다. 사람이 먼저 고르고 이유를 남긴 뒤 AI가 고른 사진과 근거를 확인합니다.',
    finish:
      '실험을 다시 열면 두 표현 각각에 대해 사람과 AI가 고른 사진과 이유를 함께 볼 수 있다.',
  },
  {
    track: 'support',
    title: '사람과 AI가 어떤 단서를 읽었는지 비교하기',
    items: ['semanticset', 'g7'],
    action:
      '표현을 바꿨을 때 선택이 유지되거나 달라진 사례를 모읍니다. 단어 하나가 다른 표현부터 시작해 “지적이면서 과하게 꾸민 느낌은 없는”처럼 조건이 겹친 표현까지 시험합니다.',
    finish:
      '사용자 평가에서 선택과 근거의 일치·불일치를 따로 설명하고, 새 사진에서도 반복되는 차이를 확인할 수 있다.',
  },
  {
    track: 'support',
    title: '어떤 분석 방법을 유지할지 결정하기',
    items: ['hypotheses', 'g1'],
    action:
      '사진에서 표현을 찾는 평가와 표현에서 사진을 찾는 평가를 함께 봅니다. 같은 후보와 문구로 직접 판단, 속성 분석, 이미지·텍스트 임베딩 검색, 시각적 근거를 활용한 추론을 비교합니다. 모델을 바꿀 때는 판단 방식을 고정합니다.',
    finish:
      '범용 분석 대비 개선 여부와 채택 또는 수정할 방법에 대한 판단 근거가 있다.',
  },
  {
    track: 'support',
    title: '개인의 선택을 반영해 새 사진 예측하기',
    items: ['g2'],
    action:
      '개인화 질문과 무작위 질문으로 같은 선호를 확인하는 데 필요한 질문 수를 비교합니다.',
    finish: '질문 수와 새 사진에 대한 선택 예측 결과를 비교할 수 있다.',
  },
  {
    track: 'support',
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
  'OpenAI GPT-5.4로 생성 예시 한 회차를 완료했습니다. 직접 답변과 BECOMING의 핵심 제안은 비슷했습니다. 다음은 실제 참여자가 추가 질문의 가치와 실행 가능성을 판단하는 단계입니다.';
