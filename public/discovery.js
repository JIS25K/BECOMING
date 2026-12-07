import { photo, labeledBoard } from './photos.js';
import {
  personalArchive,
  readExperiment,
  listExperiments,
  writePersonalRun,
  deletePersonalRun,
} from './experiments.js';

const $ = (id) => document.getElementById(id);
const groups = { A: 3, P: 4, V: 2 };
const sources = Object.fromEntries(
  Object.entries(groups).map(([group, count]) => [
    group,
    Array.from({ length: count }, (_, i) => ({
      id: group + (i + 1),
      kind: '생성 예시',
      src:
        group === 'A'
          ? '/examples/look-' + (i + 1) + '.webp'
          : '/examples/discovery/look-' +
            (i + (group === 'P' ? 1 : 5)) +
            '.webp',
    })),
  ]),
);
const titles = {
  direct: '직접 AI · 첫 답변',
  discovery: '열린 가설과 비교 사진',
  revise: '교정한 개인 해석',
  before: '교정 전 예측',
  after: '교정 후 예측',
  action: 'BECOMING 실현 제안',
  matched: '직접 AI · 같은 피드백',
};
const uncertain = ['둘 다', '둘 다 아님', '모름'];
let config,
  run,
  busy = false,
  activeRequest,
  revoking = false;
const now = () => new Date().toISOString();
function element(tag, value, cls) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (cls) node.className = cls;
  return node;
}
function message(value = '', error = false) {
  $('status').textContent = value;
  $('status').className = error ? 'error' : '';
}
async function perform(fn) {
  if (busy) return;
  busy = true;
  message();
  try {
    await fn();
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    if (config) draw();
  }
}
function button(label, fn, primary = false) {
  const b = element('button', label, primary ? 'primary' : '');
  b.type = 'button';
  b.disabled = busy;
  b.addEventListener('click', () => perform(fn));
  return b;
}
function figure(item) {
  const node = element('figure'),
    img = element('img');
  img.src = item.src;
  img.alt = item.id + ' 착장';
  node.append(img, element('figcaption', item.id + ' · ' + item.kind));
  return node;
}
function setupPhotos() {
  $('anchors').replaceChildren(...sources.A.map(figure));
  $('sources').textContent = ['P', 'V']
    .map(
      (k) =>
        (k === 'P' ? '탐색용' : '확인용') +
        ' ' +
        sources[k].length +
        '장 · ' +
        sources[k][0].kind,
    )
    .join('  /  ');
}
for (const key of Object.keys(groups)) {
  $('files-' + key).onchange = (e) => {
    const input = e.target,
      files = [...input.files];
    input.value = '';
    perform(async () => {
      if (files.length !== groups[key])
        throw Error('사진 ' + groups[key] + '장을 한 번에 골라 주세요.');
      const items = await Promise.all(
        files.map(async (f, i) => ({
          id: key + (i + 1),
          kind: '제공 사진',
          src: (await photo(f)).src,
        })),
      );
      sources[key] = items;
      setupPhotos();
    });
  };
}
function updateTerms() {
  const selected = $('provider').value,
    provider = config[selected];
  const settings = {
    openai: {
      status: provider.ready
        ? '서버에 OpenAI API 키가 설정되었습니다.'
        : '서버의 .env에 OPENAI_API_KEY를 설정하고 다시 시작하세요.',
      terms:
        '사진 보드와 해당 단계의 응답은 OpenAI API가 처리합니다. 응답 저장을 끄고 요청합니다. API 데이터는 기본적으로 모델 학습에 쓰이지 않으며, 안전 모니터링 로그에는 통상 최대 30일간 보관될 수 있습니다. ',
      link: 'https://developers.openai.com/api/docs/guides/your-data',
      label: 'OpenAI 데이터 처리 조건',
    },
    gemini: {
      status: provider.ready
        ? '유료 프로젝트 사용 설정됨'
        : '서버의 .env에 GEMINI_API_KEY와 GEMINI_PAID_PROJECT=true를 설정하고 다시 시작하세요.',
      terms:
        '처리 수신자는 Google Gemini API입니다. 유료 서비스의 입력·출력은 제품 개선에 쓰이지 않으며, 안전·법적 목적으로 일정 기간 기록되거나 다른 국가에서 처리될 수 있습니다. 이미 보낸 자료에는 제공자 보관 조건이 적용됩니다. ',
      link: 'https://ai.google.dev/gemini-api/terms#paid-services',
      label: 'Google 데이터 처리 조건',
    },
    local: {
      status: '이 기기에 설치된 Ollama 비전 모델로 실행합니다.',
      terms: '선택한 Ollama 모델은 이 기기의 루프백 서버에서 처리합니다.',
    },
  }[selected];
  $('availability').textContent = provider.model + ' · ' + settings.status;
  const terms = $('terms');
  terms.replaceChildren(settings.terms);
  if (settings.link) {
    const link = element('a', settings.label);
    link.href = settings.link;
    link.target = '_blank';
    link.rel = 'noopener';
    terms.append(link);
  }
  $('start').disabled =
    busy || !provider.ready || !$('consent').checked || !$('rights').checked;
}
$('provider').onchange = () => {
  $('consent').checked = false;
  $('rights').checked = false;
  updateTerms();
};
$('consent').onchange = $('rights').onchange = () => updateTerms();
async function archive() {
  const entries = await listExperiments(personalArchive);
  $('archive').replaceChildren(
    new Option('새 회차', ''),
    ...entries.map(
      (m) =>
        new Option(
          new Date(m.created).toLocaleString('ko-KR') + ' · ' + m.title,
          m.id,
        ),
    ),
  );
  $('archive').value = run?.id || '';
}
$('archive').onchange = () => {
  location.href =
    '/discovery' +
    ($('archive').value
      ? '?run=' + encodeURIComponent($('archive').value)
      : '');
};
async function save(patch) {
  run = await writePersonalRun({ ...run, ...patch });
}
$('start-form').onsubmit = (e) => {
  e.preventDefault();
  perform(async () => {
    const provider = $('provider').value;
    if (
      !config[provider].ready ||
      !$('rights').checked ||
      !$('consent').checked
    )
      throw Error('모델과 동의를 확인해 주세요.');
    const context = Object.fromEntries(
      ['scene', 'look', 'limit'].map((k) => [k, $(k).value.trim()]),
    );
    if (Object.values(context).some((v) => !v))
      throw Error('장면, 현재 룩, 제약을 입력해 주세요.');
    const photos = await Promise.all(
      Object.values(sources)
        .flat()
        .map(async (item) => {
          if (item.src.startsWith('data:')) return item;
          const res = await fetch(item.src);
          if (!res.ok) throw Error('예시 사진을 불러올 수 없습니다.');
          return { ...item, src: (await photo(await res.blob())).src };
        }),
    );
    if (new Set(photos.map((item) => item.src)).size !== photos.length)
      throw Error(
        '같은 사진이 반복됩니다. 탐색용과 확인용 사진도 따로 골라 주세요.',
      );
    const boards = {
      initial: await labeledBoard(photos.filter((p) => !p.id.startsWith('V'))),
      held: await labeledBoard(photos.filter((p) => p.id.startsWith('V'))),
      all: await labeledBoard(photos),
    };
    run = await writePersonalRun({
      id: crypto.randomUUID(),
      created: Date.now(),
      revision: -1,
      context,
      photos,
      boards,
      provider,
      model: config[provider].model,
      consent: {
        version: config.consentVersion,
        provider,
        model: config[provider].model,
        rights: true,
        at: now(),
      },
      sourceNote: $('source-note').value.trim(),
      results: {},
      failures: [],
    });
    history.replaceState(null, '', '?run=' + run.id);
    await archive();
    draw();
    await infer('direct');
  });
};
async function infer(job) {
  if (run.results[job]) return;
  const saved = await readExperiment(run.id, personalArchive);
  if (!saved || saved.revision !== run.revision || saved.revokedAt || revoking)
    throw Error(
      '회차가 중단되었거나 다른 창에서 변경됐습니다. 새로고침해 확인해 주세요.',
    );
  if (
    run.revokedAt ||
    run.consent.version !== config.consentVersion ||
    run.model !== config[run.provider].model
  )
    throw Error(
      '동의 또는 모델 조건이 바뀌었습니다. 새 회차에서 시작해 주세요.',
    );
  const body = {
    job,
    provider: run.provider,
    model: run.model,
    rights: run.consent.rights,
    consent: run.consent.version,
    context: run.context,
  };
  body.board = ['before', 'after'].includes(job)
    ? run.boards.held
    : ['action', 'matched'].includes(job)
      ? run.boards.all
      : run.boards.initial;
  if (['revise', 'action', 'matched'].includes(job))
    body.feedback = run.feedback;
  if (['revise', 'before', 'action'].includes(job))
    body.hypotheses = run.results.discovery.output;
  if (['after', 'action'].includes(job))
    body.personal = run.results.revise.output;
  if (['action', 'matched'].includes(job)) body.checkChoice = run.checkChoice;
  const started = Date.now();
  message(titles[job] + ' 생성 중…');
  let result;
  activeRequest = new AbortController();
  try {
    const res = await fetch('/api/discovery', {
      signal: activeRequest.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    result = await res.json();
    if (!res.ok) throw Error(result.error || '모델 호출에 실패했습니다.');
  } catch (error) {
    if (revoking || run.revokedAt)
      throw Error('이후 모델 전송을 중단했습니다.');
    await save({
      failures: [
        ...run.failures,
        {
          job,
          at: now(),
          elapsedMs: Date.now() - started,
          message: error.message,
        },
      ],
    });
    throw error;
  } finally {
    activeRequest = undefined;
  }
  if (revoking || run.revokedAt) throw Error('이후 모델 전송을 중단했습니다.');
  await save({ results: { ...run.results, [job]: result } });
  message();
}
function panel(parent, title, description) {
  const box = element('div', undefined, 'panel');
  box.append(element('h2', title));
  if (description) box.append(element('p', description));
  parent.append(box);
  return box;
}
function card(parent, title, rows) {
  const box = element('article', undefined, 'card');
  box.append(element('h3', title));
  for (const [name, content] of rows) {
    const p = element('p');
    p.append(element('strong', name + '  '), document.createTextNode(content));
    box.append(p);
  }
  parent.append(box);
}
function plan(parent, title, value) {
  card(parent, title, [
    ['원하는 인상', value.meaning],
    ['바꿀 한 가지', value.action],
    ['유지할 것', value.keep],
    ['볼 차이', value.observe],
  ]);
}
function pairBox(parent, ids, select) {
  const gallery = element('div', undefined, 'gallery pair'),
    actions = element('div', undefined, 'actions');
  for (const id of ids) {
    gallery.append(figure(run.photos.find((p) => p.id === id)));
  }
  for (const id of [...ids, ...uncertain])
    actions.append(button(id, () => select(id)));
  parent.append(gallery, actions);
}
function choicesLabel(parent, title, values, selected) {
  const label = element('label', title),
    sel = element('select');
  for (const v of values) sel.add(new Option(v, v));
  sel.value = selected || values[0];
  label.append(sel);
  parent.append(label);
  return sel;
}
function noteField(parent, title, value = '') {
  const label = element('label', title),
    area = element('textarea');
  area.rows = 2;
  area.maxLength = 1600;
  area.value = value;
  label.append(area);
  parent.append(label);
  return area;
}
function directPanel(parent) {
  const box = panel(parent, '직접 AI의 첫 답변');
  if (run.directSeenAt || run.checkChoice)
    plan(box, titles.direct, run.results.direct.output);
  else
    box.append(
      element(
        'p',
        '지금 열면 다음 사진 선택에 영향을 줄 수 있어, 공개 시점을 기록합니다. 마지막 비교에서도 읽을 수 있습니다.',
      ),
      button('직접 답변 먼저 보기', () => save({ directSeenAt: now() })),
    );
}
function assessment(parent) {
  const box = panel(
    parent,
    '내 경험과 실제 시도',
    '기기 안에만 저장합니다. 나중에 다시 열어 시도 결과를 추가할 수 있습니다.',
  );
  const old = run.review || {};
  const best = choicesLabel(
    box,
    '결과가 내 추구미에 가까운 방식',
    [
      '미평가',
      '직접 AI 첫 답변',
      '같은 피드백을 받은 직접 AI',
      'BECOMING',
      '비슷함',
      '모두 맞지 않음',
    ],
    old.best,
  );
  const ux = choicesLabel(
    box,
    '다시 쓰고 싶은 과정',
    [
      '미평가',
      '한 번에 직접 묻기',
      '사진 선택과 교정을 거치기',
      '둘 다',
      '둘 다 아님',
    ],
    old.ux,
  );
  const possible = choicesLabel(
    box,
    'BECOMING 제안 실행 가능성',
    ['미평가', '가능', '어려움'],
    old.possible,
  );
  const intent = choicesLabel(
    box,
    '시도 의사',
    ['미평가', '시도하고 싶음', '시도하고 싶지 않음', '보류'],
    old.intent,
  );
  const outcome = choicesLabel(
    box,
    '실제 시도 결과',
    [
      '미시도',
      '시도 · 결과 미수집',
      '변경한 쪽이 목표에 가까움',
      '그대로가 목표에 가까움',
      '차이 없음',
    ],
    old.outcome,
  );
  const note = noteField(
    box,
    '결정한 이유 · 부담스럽거나 유용했던 점',
    old.note,
  );
  box.append(
    button(
      '내 평가 저장',
      async () => {
        await save({
          review: {
            best: best.value,
            ux: ux.value,
            possible: possible.value,
            intent: intent.value,
            outcome: outcome.value,
            note: note.value.trim(),
            at: now(),
          },
        });
        message('이 기기에 평가를 저장했습니다.');
      },
      true,
    ),
  );
  if (old.at)
    box.append(
      element(
        'p',
        '저장됨 · ' + new Date(old.at).toLocaleString('ko-KR'),
        'meta',
      ),
    );
}
function draw() {
  const parent = $('session');
  $('setup').hidden = Boolean(run);
  parent.hidden = !run;
  $('archive').disabled = busy;
  if (!run) {
    updateTerms();
    return;
  }
  const r = run.results,
    top = element('div', undefined, 'actions');
  parent.replaceChildren(top);
  top.append(element('strong', run.context.scene + ' · ' + run.model));
  if (!run.revokedAt) {
    const stop = element('button', '이후 모델 전송 중단');
    stop.type = 'button';
    stop.onclick = async () => {
      if (
        revoking ||
        !confirm(
          '이 회차에서 앞으로의 모델 전송을 중단할까요? 저장한 결과는 다시 볼 수 있습니다.',
        )
      )
        return;
      revoking = true;
      activeRequest?.abort();
      try {
        const current = await readExperiment(run.id, personalArchive);
        if (!current) throw Error('이미 삭제된 회차입니다.');
        run = await writePersonalRun({ ...current, revokedAt: now() });
        draw();
      } catch (e) {
        message(e.message, true);
      } finally {
        revoking = false;
      }
    };
    top.append(stop);
  }
  top.append(
    button('이 회차 삭제', async () => {
      if (confirm('이 브라우저에서 사진과 회차 기록을 삭제할까요?')) {
        await deletePersonalRun(run.id);
        location.replace('/discovery');
      }
    }),
  );
  if (run.revokedAt)
    parent.append(element('p', '동의를 철회해 모델 전송을 중단한 회차입니다.'));
  const info = document.createElement('details'),
    summary = element('summary', '입력 사진·상황과 호출 기록');
  info.append(
    summary,
    element('p', run.context.look + ' · ' + run.context.limit),
  );
  const g = element('div', undefined, 'gallery');
  g.append(...run.photos.filter((p) => p.id.startsWith('A')).map(figure));
  info.append(g);
  if (run.sourceNote)
    info.append(element('p', '사진 출처 · ' + run.sourceNote));
  if (run.directSeenAt)
    info.append(
      element(
        'p',
        '첫 직접 답변 사전 공개 · ' +
          new Date(run.directSeenAt).toLocaleString('ko-KR'),
      ),
    );
  for (const j of Object.values(r))
    info.append(
      element(
        'p',
        titles[j.job] +
          ' · ' +
          j.model +
          ' · ' +
          (j.elapsedMs / 1000).toFixed(1) +
          '초 · ' +
          j.promptVersion +
          ' · 입력 ' +
          j.inputHash.slice(0, 12),
        'meta',
      ),
    );
  for (const f of run.failures)
    info.append(element('p', titles[f.job] + ' · ' + f.message, 'meta'));
  parent.append(info);
  function next(label, ...jobs) {
    if (!run.revokedAt)
      parent.append(
        button(
          label,
          async () => {
            for (const j of jobs) await infer(j);
          },
          true,
        ),
      );
  }
  if (!r.direct) {
    next('직접 AI 답변 생성', 'direct');
    return;
  }
  directPanel(parent);
  if (!r.discovery) {
    next('추구미 가설과 비교 사진 찾기', 'discovery');
    return;
  }
  const h = r.discovery.output;
  if (h.pair === '보류') {
    const box = panel(
      parent,
      '두 가설을 가를 사진을 찾지 못했습니다',
      '원래 가설과 보류를 이 회차에 남깁니다. 탐색 후보를 교체하면 새 회차로 비교할 수 있습니다.',
    );
    box.append(element('p', h.name1 + ' / ' + h.name2));
    if (!run.firstDiscovery && !run.revokedAt)
      box.append(
        button('같은 후보로 한 번 재탐색', async () => {
          const results = { ...r };
          delete results.discovery;
          await save({ firstDiscovery: r.discovery, results });
          await infer('discovery');
        }),
      );
    return;
  }
  const ids = h.pair.split(' / ');
  if (!run.choice) {
    const box = panel(
      parent,
      '이 장면에서 내가 직접 입고 싶은 쪽은?',
      run.context.scene + ' · 추구미 해석은 선택을 저장한 뒤 공개합니다.',
    );
    const order = parseInt(run.id.slice(-1), 16) % 2 ? [...ids].reverse() : ids;
    const reason = noteField(box, '선택의 이유 (선택 사항)');
    pairBox(box, order, (id) =>
      save({
        choice: id,
        choiceReason: reason.value.trim(),
        choiceAt: now(),
        shownOrder: order,
      }),
    );
    return;
  }
  const box = panel(
    parent,
    '내 선택과 두 가지 해석',
    '공개 전 내 선택 · ' + run.choice,
  );
  const shown = element('div', undefined, 'gallery pair');
  shown.append(
    ...run.shownOrder.map((id) => figure(run.photos.find((p) => p.id === id))),
  );
  box.append(shown);
  if (run.choiceReason)
    box.append(element('p', '공개 전 이유 · ' + run.choiceReason));
  const cards = element('div', undefined, 'cards');
  box.append(cards);
  for (const [i, id] of ids.entries()) {
    const n = i + 1;
    card(cards, h['name' + n], [
      ['관찰 · ' + h['anchor' + n], h['evidence' + n]],
      ['가까운 개념', h['near' + n]],
      ['반례 조건', h['against' + n]],
      ['예상 선택', id],
    ]);
  }
  if (!run.feedback) {
    const note = noteField(
      box,
      '내 뜻으로 고치기 · 보기 좋은 점과 내가 입고 싶은 점이 다르면 적어 주세요 (선택)',
    );
    box.append(
      button(
        '내 해석 저장',
        () =>
          save({
            feedback: {
              pair1: ids[0],
              pair2: ids[1],
              choice: run.choice,
              ...(run.choiceReason ? { blindReason: run.choiceReason } : {}),
              correction: note.value.trim() || '추가 교정 없음',
            },
            feedbackAt: now(),
          }),
        true,
      ),
    );
    return;
  }
  box.append(element('p', '내 교정 · ' + run.feedback.correction));
  if (!r.revise || !r.before || !r.after) {
    next('교정 반영하고 새 사진 예측하기', 'revise', 'before', 'after');
    return;
  }
  card(box, '교정 후 개인 해석', [
    ['의미', r.revise.output.meaning],
    ['달라진 점', r.revise.output.change],
    ['미확인', r.revise.output.unknown],
  ]);
  if (!run.checkChoice) {
    const check = panel(
      parent,
      '새로운 두 사진 중 직접 시도할 쪽은?',
      run.context.scene +
        ' · 두 예측은 이미 저장했습니다. 선택한 뒤 공개합니다.',
    );
    pairBox(check, ['V1', 'V2'], (id) =>
      save({ checkChoice: id, checkAt: now() }),
    );
    return;
  }
  const check = panel(
    parent,
    '새 사진에서 확인한 선택',
    '내 선택 · ' + run.checkChoice,
  );
  const heldGallery = element('div', undefined, 'gallery pair');
  heldGallery.append(
    ...run.photos.filter((p) => p.id.startsWith('V')).map(figure),
  );
  check.append(heldGallery);
  for (const j of ['before', 'after'])
    check.append(
      element(
        'p',
        titles[j] + ' · ' + r[j].output.pick + ' — ' + r[j].output.reason,
      ),
    );
  if (!r.action || !r.matched) {
    next('두 방식의 실현 제안 받기', 'matched', 'action');
    return;
  }
  const compare = panel(
    parent,
    '같은 피드백으로 만든 두 제안',
    '두 방식 모두 같은 사진·상황·선택·교정을 받았습니다. BECOMING은 중간에 만든 가설과 개인 해석도 사용합니다.',
  );
  const attempts = [...Object.values(r), ...run.failures];
  if (run.firstDiscovery) attempts.push(run.firstDiscovery);
  for (const [label, jobs] of [
    ['처음에 직접 묻기', ['direct']],
    ['같은 피드백으로 직접 묻기', ['matched']],
    [
      '사진을 고르고 해석을 교정하기',
      ['discovery', 'revise', 'before', 'after', 'action'],
    ],
  ]) {
    const calls = attempts.filter((attempt) => jobs.includes(attempt.job));
    const seconds = calls.reduce((sum, call) => sum + call.elapsedMs, 0) / 1000;
    compare.append(
      element(
        'p',
        label +
          ' · 모델 호출 ' +
          calls.length +
          '회 · 합산 ' +
          seconds.toFixed(1) +
          '초',
        'meta',
      ),
    );
  }
  const outputs = element('div', undefined, 'cards');
  compare.append(outputs);
  plan(outputs, titles.matched, r.matched.output);
  plan(outputs, titles.action, r.action.output);
  if (new Set(Object.values(r).map((j) => j.model)).size > 1)
    compare.append(
      element(
        'p',
        '응답 모델 버전이 달라졌습니다. 이 회차는 동일 버전 비교에서 제외하세요.',
      ),
    );
  assessment(parent);
}
async function init() {
  setupPhotos();
  const res = await fetch('/api/discovery');
  if (!res.ok) throw Error('모델 설정을 불러올 수 없습니다.');
  config = await res.json();
  if (config.openai?.ready) $('provider').value = 'openai';
  const id = new URLSearchParams(location.search).get('run');
  if (id) {
    run = await readExperiment(id, personalArchive);
    if (!run) message('이 브라우저에서 해당 회차를 찾을 수 없습니다.', true);
  }
  await archive();
  draw();
}
init().catch((e) => message(e.message, true));
