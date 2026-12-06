import {
  listExperiments,
  saveExperiment,
  readExperiment,
  saveAnswers,
  blindOrder,
  markRevealed,
  saveEvaluation,
  deleteExperiment,
} from './experiments.js';
import { axes, patterns, nextQuestion, profile } from './profile.js';
import { photo, contactSheet } from './photos.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const examplePaths = [1, 2, 3].map((n) => `/examples/look-${n}.webp`);
const photos = [];
let result = null;
let answers = [];
let controller = null;
let importing = false;
let archiveBusy = true;
let activeRun = null;
const archiveStatus = (message) => {
  $('archive-state').textContent = message;
};
function selectRun(meta) {
  activeRun = meta;
  const url = new URL(location.href);
  url.searchParams.set('experiment', meta?.id ?? 'new');
  history.replaceState(null, '', url);
  $('saved-runs').value = meta?.id ?? '';
  $('delete-run').hidden = !meta;
}
async function loadIndex() {
  const runs = await listExperiments();
  $('saved-runs').replaceChildren(
    new Option('새 실험', ''),
    ...runs.map(
      (run) =>
        new Option(
          `${new Date(run.created).toLocaleString('ko-KR')} · 실험 ${run.id.slice(0, 6)} · ${run.count}장`,
          run.id,
        ),
    ),
  );
  $('saved-runs').value = activeRun?.id ?? '';
  return runs;
}
async function reopen(id) {
  const saved = id ? await readExperiment(id) : null;
  resetResult();
  photos.length = 0;
  if (saved) {
    photos.push(...saved.photos);
    answers = saved.meta.answers;
    selectRun(saved.meta);
    showResult(saved.result);
    archiveStatus('저장된 실험을 열었습니다.');
  } else archiveStatus(id ? '저장된 실험을 찾을 수 없습니다.' : '');
}
async function archiveOperation(work) {
  archiveBusy = true;
  renderBoard();
  try {
    await work();
  } catch (error) {
    const message = `보관함을 사용할 수 없습니다. ${error.message}`;
    archiveStatus(message);
    if (!$('blind').hidden && !$('blind-form').hidden)
      $('blind-message').textContent = message;
  } finally {
    archiveBusy = false;
    renderBoard();
  }
}
async function persistResult() {
  try {
    const meta = await saveExperiment(photos, result, answers);
    selectRun(meta);
  } catch {
    $('retry-save').hidden = false;
    archiveStatus(
      '저장하지 못했습니다. 브라우저 저장 공간을 확인한 후 다시 시도해 주세요.',
    );
    return;
  }
  $('retry-save').hidden = true;
  displayComparison();
  try {
    await loadIndex();
    archiveStatus('이 브라우저에 저장했습니다.');
  } catch {
    archiveStatus('실험을 저장했습니다. 목록을 갱신하려면 새로고침해 주세요.');
  }
}
$('saved-runs').onchange = () =>
  archiveOperation(() => reopen($('saved-runs').value));
$('retry-save').onclick = () => archiveOperation(persistResult);
$('delete-run').onclick = () => {
  if (
    !activeRun ||
    !confirm(
      '이 브라우저에서 이 실험의 사진, 두 분석 결과와 선택 기록을 삭제할까요?',
    )
  )
    return;
  void archiveOperation(async () => {
    await deleteExperiment(activeRun.id);
    await reopen('');
    await loadIndex();
    archiveStatus('실험을 삭제했습니다.');
  });
};
async function changeAnswers(next) {
  if (archiveBusy || controller || importing) return;
  await archiveOperation(async () => {
    if (activeRun) {
      activeRun = await saveAnswers(activeRun, next);
      archiveStatus('선택을 저장했습니다.');
    }
    answers = next;
    renderProfile();
    $('changes').focus();
  });
}
const notify = (text) => {
  $('notice').textContent = text;
};
function picture(src, alt) {
  const img = el('img');
  img.src = src;
  img.alt = alt;
  return img;
}
function renderBoard() {
  const locked = Boolean(controller) || importing || archiveBusy;
  $('saved-runs').disabled = locked;
  $('blind-inputs').disabled = locked;
  $('return-blind').disabled = locked;
  $('delete-run').disabled = locked;
  $('retry-save').disabled = locked;
  $('upload').disabled = locked || photos.length >= 20;
  $('upload').lastChild.textContent = photos.length
    ? '사진 더하기'
    : '내 사진 불러오기';
  $('upload').className = photos.length ? 'secondary' : 'primary';
  $('run').hidden = !photos.length;
  $('run').disabled = locked || photos.length < 2;
  $('run').firstChild.textContent = result ? '다시 분석 ' : '두 분석 시작 ';
  $('example').hidden = photos.length > 0;
  $('example').disabled = locked;
  $('clear').hidden = !photos.length;
  $('clear').disabled = locked;
  $('board-label').textContent = photos.length
    ? `내 레퍼런스 · ${photos.length}장 / 최대 20장`
    : '예시 레퍼런스 · 3장';
  const gallery = $('gallery');
  gallery.classList.toggle('personal', !!photos.length);
  const items = photos.length
    ? photos
    : examplePaths.map((src, i) => ({
        src,
        name: ['여유로운 검정 재킷', '몸에 맞는 검정 재킷', '벽돌색 카디건'][i],
      }));
  gallery.replaceChildren(
    ...items.map((item, index) => {
      const tile = el('div', undefined, 'tile');
      tile.append(picture(item.src, item.name));
      if (photos.length) {
        tile.append(el('span', `사진 ${index + 1}`, 'tag'));
        const remove = el('button', '×', 'remove');
        remove.type = 'button';
        remove.disabled = locked;
        remove.setAttribute('aria-label', `사진 ${index + 1} 빼기`);
        remove.onclick = () => {
          photos.splice(index, 1);
          resetResult();
          renderBoard();
          notify('');
        };
        tile.append(remove);
      }
      return tile;
    }),
  );
}
function resetResult() {
  selectRun(null);
  archiveStatus('');
  $('retry-save').hidden = true;
  result = null;
  resetComparison();
  answers = [];
  $('direct').replaceChildren(
    el('p', '사진을 한데 모아 보았을 때 드러나는 스타일을 읽습니다.'),
  );
  $('structured').replaceChildren(
    el(
      'p',
      '각 사진의 색감, 실루엣, 질감, 디테일을 살펴보고 반복되는 요소와 예외를 찾습니다.',
    ),
  );
  $('analysis-state').textContent = '분석 대기';
  $('version').textContent = '선택 대기';
  $('observations').hidden = true;
  $('observations').open = false;
  $('observed').replaceChildren();
  $('interactive').hidden = true;
  $('profile-empty').hidden = false;
  $('question').replaceChildren();
  $('changes').replaceChildren();
}
async function addFiles(files) {
  if (archiveBusy || controller || importing || !files.length) return;
  if (files.length + photos.length > 20)
    return notify(
      '한 번에 최대 20장까지 비교할 수 있습니다. 사진 수를 줄여 주세요.',
    );
  importing = true;
  notify('사진을 준비하고 있습니다.');
  renderBoard();
  try {
    const batch = [];
    for (const file of files) batch.push(await photo(file));
    photos.push(...batch);
    resetResult();
    notify(photos.length === 1 ? '비교할 사진을 한 장 더 골라 주세요.' : '');
  } catch (error) {
    notify(error.message);
  } finally {
    importing = false;
    renderBoard();
  }
}
$('upload').onclick = () => $('files').click();
$('files').onchange = () => {
  void addFiles([...$('files').files]);
  $('files').value = '';
};
$('clear').onclick = () => {
  photos.length = 0;
  resetResult();
  renderBoard();
  notify('');
};
$('example').onclick = async () => {
  if (archiveBusy || importing || controller) return;
  importing = true;
  renderBoard();
  try {
    const batch = await Promise.all(
      examplePaths.map(async (url, i) => {
        const response = await fetch(url);
        if (!response.ok)
          throw new Error(
            '예시 이미지를 불러오지 못했습니다. 다시 시도해 주세요.',
          );
        return photo(
          new File([await response.blob()], `예시 착장 ${i + 1}.webp`, {
            type: 'image/webp',
          }),
        );
      }),
    );
    photos.push(...batch);
    resetResult();
    notify('');
  } catch (error) {
    notify(error.message);
  } finally {
    importing = false;
    renderBoard();
  }
};
for (const event of ['dragover', 'drop'])
  window.addEventListener(event, (e) => e.preventDefault());
const drop = $('references');
drop.ondragover = (e) => {
  e.preventDefault();
  if (!controller && !importing) drop.classList.add('dragging');
};
drop.ondragleave = (e) => {
  if (!drop.contains(e.relatedTarget)) drop.classList.remove('dragging');
};
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove('dragging');
  void addFiles([...e.dataTransfer.files]);
};

function renderDirect(direct) {
  $('direct').replaceChildren(
    el('h4', direct.title),
    el('p', direct.summary),
    el('p', `아직 모르는 점 · ${direct.uncertainty}`, 'uncertain'),
  );
}
function structuredSummary(rows) {
  const signals = patterns(rows);
  const repeated = signals.filter((s) => s.ids.length >= 2).slice(0, 3);
  const evidence = repeated.map(
    (item) =>
      `${item.value} · ${rows.length}장 중 ${item.ids.length}장 (사진 ${item.ids.join(', ')})`,
  );
  const split = Object.entries(axes).find(([axis, { values }]) =>
    values.every((value) => rows.some((row) => row[axis] === value)),
  );
  const annotation = split
    ? `${split[1].name}에서는 차이가 보입니다. ${split[1].values
        .map(
          (value) =>
            `${value} — 사진 ${rows
              .filter((row) => row[split[0]] === value)
              .map((row) => row.id)
              .join(', ')}`,
        )
        .join(' / ')}`
    : '어떤 요소를 직접 구현하고 싶은지는 이미지 선택으로 확인해 보세요.';
  return {
    title: repeated[0]?.value || '뚜렷한 반복은 아직 적어요',
    description: repeated.length
      ? '여러 사진에 되풀이된 특징입니다.'
      : '서로 다른 사진에서 공통 근거를 충분히 찾지 못했습니다.',
    evidence,
    annotation,
  };
}
function renderStructured(rows, summary) {
  const ul = el('ul', undefined, 'evidence');
  ul.append(...summary.evidence.map((text) => el('li', text)));
  $('structured').replaceChildren(
    el('h4', summary.title),
    el('p', summary.description),
    ul,
    el('p', summary.annotation, 'uncertain'),
  );
  $('observed').replaceChildren(
    ...rows.map((row) => {
      const line = el('div', undefined, 'obs');
      const copy = el('div');
      copy.append(
        el('strong', `사진 ${row.id}`),
        el('p', row.note),
        el(
          'small',
          Object.entries(axes)
            .map(([axis, d]) => `${d.name} · ${row[axis]}`)
            .join(' / '),
        ),
      );
      line.append(picture(photos[row.id - 1].src, `근거 사진 ${row.id}`), copy);
      return line;
    }),
  );
  $('observations').hidden = false;
}
function profileCard(state, title, after) {
  const card = el('div');
  card.append(el('small', title), el('h4', state.lead));
  if (state.checks.length) {
    const list = el('ul', undefined, 'selected');
    for (const check of state.checks) {
      const label = check.axis ? axes[check.axis].name : '전체 인상';
      const text = check.choice
        ? `사진 ${check.choice} 선택${check.value ? ` · ${check.value}` : ''}`
        : `사진 ${check.pair.join('·')} 모두 내 추구미와 거리 있음`;
      list.append(el('li', `${label} — ${text}`));
    }
    card.append(list);
  }
  const pending = state.remaining
    .filter((s, i, arr) => arr.findIndex((x) => x.axis === s.axis) === i)
    .slice(0, 2);
  if (state.checks.some((check) => check.choice && !check.axis && check.note)) {
    const check = state.checks.findLast(
      (check) => check.choice && !check.axis && check.note,
    );
    card.append(el('p', `선택한 사진의 특징 · ${check.note}`));
  }
  if (pending.length)
    card.append(
      el('p', `사진에서 추정 · ${pending.map((s) => s.value).join(', ')}`),
    );
  else if (!state.checks.length)
    card.append(el('p', '관찰만으로는 선호를 좁히기 어렵습니다.'));
  if (after && !state.checks.length)
    card.append(el('p', '사진을 선택하면 이곳에 반영됩니다.'));
  return card;
}
function renderProfile() {
  const { rows } = result;
  $('profile-empty').hidden = true;
  $('interactive').hidden = false;
  $('version').textContent = `선택 ${answers.length}회`;
  const q = nextQuestion(rows, answers);
  const container = $('question');
  container.replaceChildren();
  if (q) {
    const title = q.axis
      ? `${axes[q.axis].name}을 기준으로, 직접 입고 싶은 쪽은?`
      : '전체적인 모습이 내 추구미에 더 가까운 쪽은?';
    container.append(
      el('h3', title),
      el(
        'p',
        q.axis
          ? '두 사진에서 이 요소만 생각하며 골라보세요.'
          : '두 사진 사이에 뚜렷한 속성 차이가 없어 사진 자체에 대한 선호를 기록합니다.',
        'question-help',
      ),
    );
    const choose = (id) =>
      changeAnswers([...answers, { pair: q.pair, axis: q.axis, choice: id }]);
    const choices = el('div', undefined, 'choices');
    for (const id of q.pair) {
      const row = rows[id - 1];
      const button = el('button', undefined, 'choice');
      button.type = 'button';
      button.append(
        picture(photos[id - 1].src, `착장 사진 ${id}`),
        el('strong', `사진 ${id}${q.axis ? ` · ${row[q.axis]}` : ''}`),
      );
      button.onclick = () => choose(id);
      choices.append(button);
    }
    const neither = el('button', '둘 다 내 추구미와 달라요', 'choice-action');
    neither.onclick = () => choose(null);
    container.append(choices, neither);
  } else {
    container.append(
      el('h3', '선택을 반영했습니다.'),
      el(
        'p',
        '마지막 선택을 되돌리면 다른 답이 프로필을 어떻게 바꾸는지 볼 수 있어요.',
        'question-help',
      ),
    );
  }
  const diff = el('div', undefined, 'diff');
  diff.append(
    profileCard(profile(rows, []), '선택 전 · 사진 기반 가설', false),
    profileCard(profile(rows, answers), '선택 후 · 내 응답 반영', true),
  );
  $('changes').replaceChildren(diff);
  $('undo').hidden = !answers.length;
}
$('undo').onclick = () => changeAnswers(answers.slice(0, -1));
function resetComparison() {
  $('blind-form').reset();
  $('blind-options').replaceChildren();
  $('blind-message').textContent = '';
  $('blind').hidden = true;
  $('return-blind').hidden = true;
  $('named-results').hidden = false;
  $('profile').hidden = false;
  $('profile-link').hidden = false;
  $('analysis-h').textContent = '두 분석 비교';
}
function displayComparison(showDetails = false) {
  resetComparison();
  if (!activeRun || !result) return;
  const evaluation = activeRun.evaluation;
  const masked = !evaluation && !showDetails;
  $('analysis-h').textContent = masked ? '블라인드 비교' : '두 분석 비교';
  $('blind').hidden = !masked && !evaluation;
  $('blind-form').hidden = !masked;
  $('named-results').hidden = masked;
  $('observations').hidden = masked;
  $('profile').hidden = masked;
  $('profile-link').hidden = masked;
  $('return-blind').hidden = !showDetails || !!evaluation;
  if (evaluation) {
    $('blind-heading').textContent = '저장한 평가';
    const name = evaluation.method === 'direct' ? '전체 인상' : '요소별 분석';
    $('blind-message').textContent =
      `설명 ${evaluation.slot + 1} · ${name} 선택\n${evaluation.reason}`;
    return;
  }
  if (!masked) return;
  $('blind-heading').textContent = '어느 설명이 내 추구미에 더 맞나요?';
  const { direct, structured } = result;
  const texts = {
    direct: [direct.title, direct.summary, direct.uncertainty],
    structured: [
      structured.title,
      [structured.description, ...structured.evidence].join(' '),
      structured.annotation,
    ],
  };
  blindOrder(activeRun.id).forEach((method, slot) => {
    const label = el('label', undefined, 'blind-option');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'blind-choice';
    radio.value = String(slot);
    radio.required = true;
    radio.setAttribute('aria-label', `설명 ${slot + 1}`);
    const [title, summary, extra] = texts[method];
    label.append(
      radio,
      el('strong', `설명 ${slot + 1}`),
      el('h4', title),
      el('p', summary),
      el('p', extra),
    );
    $('blind-options').append(label);
  });
}
$('return-blind').onclick = () => displayComparison();
$('skip-blind').onclick = () =>
  archiveOperation(async () => {
    activeRun = await markRevealed(activeRun);
    displayComparison(true);
  });
$('blind-form').onsubmit = async (event) => {
  event.preventDefault();
  if (archiveBusy || !activeRun || activeRun.evaluation) return;
  const choice = $('blind-form').querySelector('input:checked');
  if (!choice || !$('blind-reason').value.trim()) {
    $('blind-message').textContent = '선택한 이유를 적어 주세요.';
    $('blind-reason').focus();
    return;
  }
  await archiveOperation(async () => {
    activeRun = await saveEvaluation(
      activeRun,
      Number(choice.value),
      $('blind-reason').value,
    );
    displayComparison();
    archiveStatus('평가를 이 실험에 저장했습니다.');
  });
};
function showResult(event) {
  result = event;
  renderDirect(event.direct);
  renderStructured(event.rows, event.structured);
  renderProfile();
  $('analysis-state').textContent = `${event.model} · ${event.seconds}초`;
  displayComparison();
}
async function handleEvent(event) {
  if (event.type === 'error') throw new Error(event.text);
  if (event.type === 'progress') $('progress').textContent = event.text;

  if (event.type === 'complete') {
    result = { ...event, structured: structuredSummary(event.rows) };
    answers = [];
    await persistResult();
    showResult(result);
  }
}
async function refreshStatus() {
  try {
    const response = await fetch('/api/status');
    const state = await response.json();
    $('model-state').textContent = state.ready
      ? '로컬 모델 준비됨'
      : '로컬 모델 준비 필요';
    $('model-state').classList.toggle('online', state.ready);
    if (!state.ready)
      notify(
        `Ollama를 실행하고 로컬 모델을 받아 주세요.\nollama pull ${state.model}`,
      );
  } catch {
    $('model-state').textContent = '연결 확인 필요';
  }
}
$('cancel').onclick = () => controller?.abort();
$('run').onclick = async () => {
  if (archiveBusy || controller || importing || photos.length < 2) return;
  controller = new AbortController();
  resetResult();
  renderBoard();
  notify('');
  $('analysis-state').textContent = '분석 중';
  $('progress-area').hidden = false;
  $('progress').textContent = '사진 묶음을 준비하고 있습니다.';
  $('analysis').scrollIntoView({ block: 'start' });
  try {
    const sheet = await contactSheet(photos);
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sheet,
        images: photos.map((p) => p.src.split(',')[1]),
      }),
      signal: controller.signal,
    });
    if (!response.ok)
      throw new Error(
        (await response.json()).error || '분석을 시작할 수 없습니다.',
      );
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines)
        if (line.trim()) await handleEvent(JSON.parse(line));
    }
    if (buffer.trim()) await handleEvent(JSON.parse(buffer));
    if (!result) throw new Error('분석 연결이 끊겼습니다. 다시 시도해 주세요.');
  } catch (error) {
    const cancelled = controller.signal.aborted;
    resetResult();
    $('analysis-state').textContent = cancelled ? '분석 취소됨' : '분석 실패';
    const message = cancelled
      ? '분석을 취소했습니다. 사진은 그대로 남아 있습니다.'
      : error.message;
    notify(message);
    $('direct').replaceChildren(el('p', message));
  } finally {
    controller = null;
    $('progress-area').hidden = true;
    renderBoard();
  }
};
void archiveOperation(async () => {
  const runs = await loadIndex();
  const requested = new URL(location.href).searchParams.get('experiment');
  const id = requested ?? runs[0]?.id;
  if (id && id !== 'new') await reopen(id);
});
void refreshStatus();
