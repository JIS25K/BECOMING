const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (cls) result.className = cls;
  return result;
};
const date = (value) =>
  new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Seoul',
  }).format(new Date(value));
function link(text, url) {
  const a = el('a', text, 'evidence-link');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
function linkTo(id, url) {
  const a = $(id);
  a.hidden = !url;
  if (url) {
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
}
let snapshot,
  editing,
  saving = false;
let view = 'sequence';
let expanded = null;
function pill(status) {
  const cls = ['통과', '구현 완료', '완료'].includes(status)
    ? 'done'
    : ['일부 구현', '진행 중', '검증 중', '재검토'].includes(status)
      ? 'active'
      : '';
  return el('span', status, `pill ${cls}`);
}
function openEditor(item) {
  editing = { id: item.id, version: item.version };
  $('edit-item').textContent = item.title;
  $('status').replaceChildren(
    ...(item.options ?? snapshot.statuses[item.group]).map(
      (value) => new Option(value, value),
    ),
  );
  $('status').value = item.status;
  $('note').value = '';
  $('url').value = '';
  $('form-error').textContent = '';
  $('editor').showModal();
  $('note').focus();
}
function entry(item) {
  const root = el('details', undefined, 'entry');
  root.dataset.id = item.id;
  root.open = expanded === item.id;
  const summary = el('summary');
  const title =
    item.group === 'gate'
      ? `${item.id.toUpperCase()} · ${item.title}`
      : item.title;
  summary.append(el('span', title, 'entry-title'), pill(item.status));
  root.ontoggle = () => {
    if (root.open) expanded = item.id;
    else if (expanded === item.id) expanded = null;
  };
  const body = el('div', undefined, 'entry-body');
  if (item.criterion) body.append(el('p', item.criterion, 'question'));
  if (item.latest) {
    body.append(
      el('p', item.latest.note, 'latest'),
      el('small', `${date(item.latest.at)} 기록`),
    );
    if (item.latest.url)
      body.append(
        document.createTextNode(' · '),
        link('기록 근거 ↗', item.latest.url),
      );
    const base = el('details');
    base.append(el('summary', '로드맵 설명 보기'), el('p', item.detail));
    body.append(base);
  } else body.append(el('p', item.detail));
  const actions = el('div', undefined, 'row-actions');
  const edit = el('button', '진행 기록 추가', 'action');
  edit.type = 'button';
  edit.onclick = () => openEditor(item);
  actions.append(edit);
  if (item.source)
    actions.append(
      link(
        '구현 근거 ↗',
        `${snapshot.repo}/blob/${item.sourceRef ?? snapshot.baselineCommit}/${item.source}`,
      ),
    );
  body.append(actions);
  root.append(summary, body);
  return root;
}
function journal() {
  const list = el('ul', undefined, 'history-list');
  for (const change of snapshot.history) {
    const item = snapshot.records.find((r) => r.id === change.itemId);
    const li = el('li'),
      content = el('div'),
      when = el('time', date(change.at));
    when.dateTime = change.at;
    content.append(
      el('h3', item.title),
      el(
        'small',
        change.previous === change.status
          ? `상태 유지 · ${change.status}`
          : `${change.previous} → ${change.status}`,
      ),
      el('p', change.note),
    );
    if (change.url) content.append(link('근거 보기 ↗', change.url));
    li.append(when, content);
    list.append(li);
  }
  if (!snapshot.history.length)
    list.append(
      el(
        'li',
        '아직 추가한 기록이 없습니다. 개발 항목이나 검증 기준을 열어 진행 내용을 기록하세요.',
        'empty',
      ),
    );
  const git = el('ul', undefined, 'history-list');
  for (const commit of snapshot.commits) {
    const li = el('li'),
      content = el('div'),
      when = el('time', date(commit.at));
    when.dateTime = commit.at;
    content.append(
      document.createTextNode(commit.title),
      el('code', commit.sha.slice(0, 7)),
    );
    li.append(when, content);
    git.append(li);
  }
  if (!snapshot.commits.length)
    git.append(
      el('li', '이 작업 폴더에서 Git 기록을 읽을 수 없습니다.', 'empty'),
    );
  $('list').replaceChildren(list, el('h2', '최근 로컬 커밋', 'log-title'), git);
}
function renderSequence() {
  const byId = new Map(snapshot.records.map((record) => [record.id, record]));
  const steps = snapshot.developmentSteps
    .filter((step) => step.track !== 'support')
    .map((step) => ({
      ...step,
      records: step.items.map((id) => byId.get(id)),
    }));
  const done = (step) =>
    step.records.every((record) =>
      ['구현 완료', '완료', '통과'].includes(record.status),
    );
  const current = steps.findIndex((step) => !done(step));
  const following = steps.findIndex(
    (step, index) => index > current && !done(step),
  );
  const list = el('ol', undefined, 'sequence');
  steps.forEach((step, index) => {
    const active = index === current;
    const li = el('li', undefined, active ? 'current' : '');
    const number = el('span', String(index + 1), 'step-number');
    number.setAttribute('aria-hidden', 'true');
    const copy = el('div');
    const state = done(step)
      ? '완료'
      : active
        ? '지금 할 일'
        : index === following
          ? '바로 다음'
          : '이후';
    copy.append(el('span', state, 'step-state'), el('h3', step.title));
    if (active) li.setAttribute('aria-current', 'step');
    const detail = active ? el('div') : el('details');
    if (!active) detail.append(el('summary', '완료 기준 보기'));
    detail.append(
      el('p', step.action),
      el('p', `완료 기준 · ${step.finish}`, 'finish'),
    );
    for (const record of step.records) {
      const button = el('button', record.title, 'step-link');
      button.onclick = () => {
        view = record.group;
        expanded = record.id;
        render();
        $('list').querySelector('details[open] > summary')?.focus();
      };
      detail.append(button);
    }
    copy.append(detail);
    li.append(number, copy);
    list.append(li);
  });
  $('list-title').textContent = '개발 순서';
  $('counts').textContent =
    current === -1
      ? '전체 단계 완료'
      : `현재 ${current + 1} / ${steps.length}단계`;
  const support = el('details');
  support.append(el('summary', '필요할 때 다시 쓸 기존 실험과 후속 연구'));
  for (const step of snapshot.developmentSteps.filter(
    (step) => step.track === 'support',
  ))
    support.append(el('h3', step.title), el('p', step.action));
  $('list').replaceChildren(list, support);
}
function render() {
  $('release-note').textContent = snapshot.releaseNote;
  const records = snapshot.records.filter((r) => r.group === view);
  document
    .querySelectorAll('[data-view]')
    .forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.view === view)),
    );
  if (view === 'sequence') renderSequence();
  else {
    $('list-title').textContent = {
      work: '개발 항목',
      gate: '단계별 통과 기준',
      history: '진행 기록',
    }[view];
    $('counts').textContent =
      view === 'history'
        ? `직접 남긴 기록 ${snapshot.history.length}건`
        : [...snapshot.statuses[view]]
            .reverse()
            .map((s) => [s, records.filter((r) => r.status === s).length])
            .filter(([, n]) => n)
            .map(([s, n]) => `${s} ${n}`)
            .join(' · ');
    if (view === 'history') journal();
    else $('list').replaceChildren(...records.map(entry));
  }
  linkTo('baseline-link', `${snapshot.repo}/commit/${snapshot.baselineCommit}`);
  linkTo('source', snapshot.roadmapUrl);
  $('loading').hidden = true;
  $('content').hidden = false;
}
async function load() {
  const res = await fetch('/api/development');
  if (!res.ok) throw new Error('개발 기록을 불러오지 못했습니다.');
  snapshot = await res.json();
  render();
}
async function refresh() {
  $('reload').disabled = true;
  try {
    await load();
    $('feedback').textContent = '최신 기록을 불러왔습니다.';
  } catch (error) {
    $('feedback').textContent = error.message;
    $('loading').hidden = true;
  } finally {
    $('reload').disabled = false;
  }
}
for (const btn of document.querySelectorAll('[data-view]'))
  btn.onclick = () => {
    view = btn.dataset.view;
    expanded = null;
    render();
  };
$('reload').onclick = refresh;
$('close').onclick = () => $('editor').close();
$('editor').addEventListener('cancel', (e) => {
  if (saving) e.preventDefault();
});
$('edit-form').onsubmit = async (e) => {
  e.preventDefault();
  if (saving) return;
  if (!$('note').value.trim()) {
    $('form-error').textContent = '변경 근거를 입력해 주세요.';
    $('note').focus();
    return;
  }
  $('form-error').textContent = '';
  saving = true;
  $('save').disabled = true;
  $('close').disabled = true;
  try {
    const res = await fetch('/api/development/updates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId: editing.id,
        version: editing.version,
        status: $('status').value,
        note: $('note').value,
        url: $('url').value,
      }),
    });
    if (!res.ok) {
      const data = await res.json();
      if (res.status === 409) {
        await load();
        const current = snapshot.records.find((x) => x.id === editing.id);
        editing.version = current.version;
        $('form-error').textContent =
          `다른 기록이 추가되었습니다. 현재 상태는 ${current.status}입니다. 최근 기록: ${current.latest?.note ?? ''}. 내용을 확인한 뒤 다시 저장해 주세요.`;
        return;
      }
      throw Error(data.error || '기록을 저장하지 못했습니다.');
    }
    expanded = editing.id;
    $('editor').close();
    try {
      await load();
      $('feedback').textContent = '진행 기록을 저장했습니다.';
      $('list').querySelector('details[open] summary')?.focus();
    } catch {
      $('feedback').textContent =
        '저장했습니다. 최신 기록을 다시 불러와 주세요.';
    }
  } catch (error) {
    $('form-error').textContent = error.message;
  } finally {
    saving = false;
    $('save').disabled = false;
    $('close').disabled = false;
  }
};
load().catch((error) => {
  $('loading').textContent = error.message;
});
