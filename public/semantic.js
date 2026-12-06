import { contactSheet, photo } from './photos.js';
import { phrases } from './semantic-phrases.js';
import {
  listExperiments,
  readExperiment,
  listSemanticRuns,
  readSemanticRun,
  saveSemanticChoices,
  saveSemanticResult,
} from './experiments.js';

const $ = (id) => document.getElementById(id);
const element = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
let photos = [],
  run = null,
  source = 'example',
  busy = false;

function lock(value) {
  busy = value;
  for (const id of ['source', 'upload', 'submit', 'archive', 'retry'])
    $(id).disabled = value;
  for (const field of $('questions').children) field.disabled = value;
}

function board(batch, label) {
  photos = batch;
  $('source-name').textContent = label;
  $('board').replaceChildren(
    ...batch.map(({ src }, index) => {
      const figure = document.createElement('figure');
      const image = new Image();
      image.src = src;
      image.alt = `후보 사진 ${index + 1}`;
      figure.append(image, element('figcaption', `사진 ${index + 1}`));
      return figure;
    }),
  );
}

function questions() {
  $('questions').replaceChildren(
    ...phrases.map((phrase, i) => {
      const field = document.createElement('fieldset');
      field.append(element('legend', phrase));
      const options = document.createElement('div');
      options.className = 'options';
      for (const number of [1, 2, 3]) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = `photo-${i}`;
        input.value = number;
        input.required = true;
        label.append(input, `사진 ${number}`);
        options.append(label);
      }
      const label = element('label', '선택한 이유');
      const reason = document.createElement('textarea');
      reason.id = label.htmlFor = `reason-${i}`;
      reason.name = reason.id;
      reason.required = true;
      reason.rows = 2;
      reason.maxLength = 2000;
      field.append(options, label, reason);
      return field;
    }),
  );
  $('judgment').hidden = false;
}

async function loadSource(value, files) {
  let batch;
  if (files) {
    if (files.length !== 3)
      throw Error('비교할 사진을 정확히 세 장 선택해 주세요.');
    batch = await Promise.all(Array.from(files, photo));
  } else if (value === 'example') {
    batch = await Promise.all(
      [1, 2, 3].map(async (n) => {
        const response = await fetch(`/examples/look-${n}.webp`);
        if (!response.ok) throw Error('예시 사진을 불러오지 못했습니다.');
        return photo(
          new File([await response.blob()], `예시 ${n}.webp`, {
            type: 'image/webp',
          }),
        );
      }),
    );
  } else {
    batch = (await readExperiment(value))?.photos;
    if (batch?.length !== 3)
      throw Error('이 브라우저에서 해당 사진 세 장을 찾지 못했습니다.');
  }
  const select = $('source');
  select.querySelector('[value="upload"]')?.remove();
  if (files) select.add(new Option('내 사진', 'upload'));
  source = select.value = value;
  board(batch, select.selectedOptions[0].textContent);
  questions();
}

function renderComparison() {
  const result = run.meta.result;
  $('sources').hidden = $('judgment').hidden = true;
  $('comparison').hidden = false;
  $('results').replaceChildren(
    ...run.choices.map((human, i) => {
      const card = document.createElement('article');
      card.append(
        element('h3', human.phrase),
        element('h4', `내 선택 · 사진 ${human.photo}`),
        element('p', human.reason),
      );
      if (result) {
        const ai = result.choices[i];
        card.append(
          element('h4', `AI 선택 · 사진 ${ai.photo}`),
          element('p', ai.reason),
        );
      }
      return card;
    }),
  );
  $('model').textContent = result
    ? `${result.model} · ${result.promptVersion}`
    : '';
  $('retry').hidden = !!result;
}

async function compare() {
  const sheet = await contactSheet(run.photos);
  const response = await fetch('/api/semantic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sheet }),
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(result.error || '로컬 AI 비교를 완료하지 못했습니다.');
  run.meta = await saveSemanticResult(run.meta, result);
  renderComparison();
  $('message').textContent =
    '두 표현의 비교 결과를 이 브라우저에 저장했습니다.';
}

async function getAI() {
  $('message').textContent =
    '내 평가를 저장했습니다. 로컬 AI가 같은 사진을 살펴보고 있습니다.';
  $('retry').hidden = true;
  try {
    await compare();
  } finally {
    $('retry').hidden = !!run.meta.result;
  }
}

async function withLock(work) {
  if (busy) return;
  lock(true);
  $('message').textContent = '';
  try {
    await work();
  } catch (error) {
    $('message').textContent = error.message;
  } finally {
    lock(false);
  }
}

function runOption(meta) {
  const stamp = new Date(meta.created).toLocaleString('ko-KR');
  return new Option(
    `${stamp} · ${meta.result ? '비교 완료' : '내 평가 저장'}`,
    meta.id,
  );
}
function updateArchive() {
  const select = $('archive');
  const old = Array.from(select.options).find((opt) => opt.value === run.id);
  if (old) old.replaceWith(runOption(run.meta));
  else select.add(runOption(run.meta), 1);
  select.value = run.id;
}

$('upload').onclick = () => $('files').click();
$('files').onchange = () =>
  withLock(async () => {
    try {
      await loadSource('upload', $('files').files);
    } finally {
      $('files').value = '';
    }
  });
$('source').onchange = () =>
  withLock(async () => {
    const value = $('source').value;
    $('source').value = source;
    await loadSource(value);
  });
$('archive').onchange = () =>
  location.assign(`/semantic?run=${encodeURIComponent($('archive').value)}`);
$('judgment').onsubmit = (event) => {
  event.preventDefault();
  if (run || photos.length !== 3) return;
  const data = new FormData(event.currentTarget);
  const choices = phrases.map((phrase, i) => ({
    phrase,
    photo: Number(data.get(`photo-${i}`)),
    reason: data.get(`reason-${i}`).trim(),
  }));
  if (choices.some((c) => !c.reason || ![1, 2, 3].includes(c.photo))) {
    $('message').textContent =
      '두 표현 모두 사진을 선택하고 이유를 적어 주세요.';
    return;
  }
  withLock(async () => {
    run = await saveSemanticChoices(photos, choices);
    history.replaceState(null, '', `/semantic?run=${run.id}`);
    updateArchive();
    renderComparison();
    await getAI();
    updateArchive();
  });
};
$('retry').onclick = () =>
  withLock(async () => {
    const saved = await readSemanticRun(run.id);
    if (!saved) throw Error('저장된 비교를 찾을 수 없습니다.');
    run = saved;
    if (run.meta.result) renderComparison();
    else await getAI();
    updateArchive();
  });

withLock(async () => {
  const records = await listSemanticRuns();
  $('archive').replaceChildren(
    new Option('새 비교', 'new'),
    ...records.map(runOption),
  );
  const id = new URLSearchParams(location.search).get('run') ?? records[0]?.id;
  if (id && id !== 'new') {
    run = await readSemanticRun(id);
    if (!run)
      throw Error(
        '이 브라우저에서 저장된 비교를 찾을 수 없습니다. 새 비교를 시작해 주세요.',
      );
    $('archive').value = id;
    board(run.photos, '저장된 사진');
    renderComparison();
    if (!run.meta.result)
      $('message').textContent =
        '내 평가가 저장되어 있습니다. AI 비교를 이어갈 수 있어요.';
    return;
  }
  const previous = (await listExperiments()).filter(
    (entry) => entry.count === 3,
  );
  $('source').replaceChildren(
    new Option('예시 착장', 'example'),
    ...previous.map(
      (entry) =>
        new Option(
          `${entry.title} · ${new Date(entry.created).toLocaleDateString('ko-KR')}`,
          entry.id,
        ),
    ),
  );
  await loadSource(previous[0]?.id ?? 'example');
});
