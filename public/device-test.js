import { clientId } from './client-id.js'

const markLabels = { untested: '미확인', pass: '통과', fail: '실패' }
const outcomes = { partial: '일부 확인', pass: '통과', fail: '실패' }
const byId = (id) => document.getElementById(id)
const node = (tag, text) => {
  const element = document.createElement(tag)
  element.textContent = text
  return element
}

export function setupDeviceTest(onLatest) {
  const form = byId('device-form'),
    panel = byId('device-test'),
    stepsBox = byId('device-steps')
  let revision,
    steps,
    recordId,
    signature,
    attempted,
    loading = false
  const draftKey = () => 'becoming.device-test.' + revision
  function checks() {
    return Object.fromEntries(steps.map((s) => [s.id, form.elements.namedItem(s.id).value]))
  }
  function saveDraft() {
    if (!revision) return
    try {
      sessionStorage.setItem(
        draftKey(),
        JSON.stringify({
          id: recordId,
          attempted,
          device: form.elements.device.value,
          note: form.elements.note.value,
          checks: checks(),
          physical: form.elements.physical.checked,
        }),
      )
    } catch {}
  }
  function initialize(data) {
    steps = data.steps
    revision = data.revision
    recordId = clientId()
    let draft
    try {
      draft = JSON.parse(sessionStorage.getItem(draftKey()))
    } catch {}
    if (draft?.id) {
      recordId = draft.id
      attempted = draft.attempted
      form.elements.device.value = draft.device
      form.elements.note.value = draft.note
      form.elements.physical.checked = !!draft.physical
    }
    for (const s of steps) {
      const label = document.createElement('label'),
        title = node('b', s.title),
        detail = node('small', s.detail),
        select = document.createElement('select')
      select.name = s.id
      select.setAttribute('aria-label', s.title + ' 결과')
      for (const [value, text] of Object.entries(markLabels)) select.add(new Option(text, value))
      select.value = draft?.checks?.[s.id] || 'untested'
      label.append(title, detail, select)
      stepsBox.append(label)
    }
    byId('device-tools').hidden = false
    byId('device-info').textContent =
      '실행 버전 ' + revision.slice(0, 7) + ' · 기기와 단계별 결과는 이 Mac에 저장해요.'
  }
  function render(data) {
    const latest = data.reports.find((r) => r.revision === data.revision)
    byId('device-status').textContent = latest
      ? '최근 결과 · ' + outcomes[latest.outcome]
      : '검증 대기'
    onLatest(latest)
    const rows = data.reports.map((r) => {
      const el = document.createElement('article')
      el.append(
        node('b', r.device + ' · ' + outcomes[r.outcome]),
        node(
          'small',
          new Date(r.observed).toLocaleString('ko-KR') + ' · ' + r.revision.slice(0, 7),
        ),
      )
      el.append(node('p', steps.map((s) => s.title + ' ' + markLabels[r.checks[s.id]]).join(' / ')))
      if (r.note) el.append(node('p', r.note))
      return el
    })
    byId('device-history').replaceChildren(
      ...(rows.length ? rows : [node('p', '아직 제출된 실기기 결과가 없어요.')]),
    )
  }
  async function refresh() {
    if (loading || document.hidden) return
    loading = true
    try {
      const res = await fetch('/v1/device-tests', { cache: 'no-store' })
      if (!res.ok) throw Error()
      const data = await res.json()
      if (!data.revision) throw Error()
      if (!revision) initialize(data)
      if (data.revision === revision)
        byId('device-info').textContent =
          '실행 버전 ' + revision.slice(0, 7) + ' · 기기와 단계별 결과는 이 Mac에 저장해요.'
      if (data.revision !== revision) {
        byId('device-info').textContent =
          '실행 버전이 바뀌었어요. 이 페이지를 새로 열어 다시 확인해 주세요.'
        form.querySelector('button').disabled = true
      }
      if (data.phone_url) {
        if (byId('phone-qr').getAttribute('src') !== data.phone_qr)
          byId('phone-qr').src = data.phone_qr
        byId('phone-url').href = data.phone_url
        byId('phone-url').textContent = data.phone_url
        byId('phone-invite').hidden = false
      }
      const key = data.revision + '|' + (data.reports[0]?.id || '')
      if (key !== signature) {
        render(data)
        signature = key
      }
    } catch {
      byId('device-info').textContent = '서버에서 결과를 읽지 못했어요. 연결되면 다시 확인해요.'
    } finally {
      loading = false
    }
  }
  form.addEventListener('input', saveDraft)
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault()
    const message = byId('device-message'),
      button = form.querySelector('button')
    if (button.disabled) return
    button.disabled = true
    try {
      const payload = {
        revision,
        device: form.elements.device.value,
        note: form.elements.note.value,
        physical: form.elements.physical.checked,
        checks: checks(),
      }
      const content = JSON.stringify(payload)
      if (attempted && attempted !== content) recordId = clientId()
      attempted = content
      saveDraft()
      const res = await fetch('/v1/device-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, id: recordId }),
      })
      if (!res.ok) throw Error((await res.json()).error)
      form.reset()
      recordId = clientId()
      attempted = undefined
      saveDraft()
      message.textContent = '결과를 저장했어요.'
      await refresh()
    } catch (err) {
      message.textContent = err.message || '결과를 저장하지 못했어요. 다시 시도해 주세요.'
    } finally {
      button.disabled = false
    }
  })
  panel.addEventListener('toggle', () => {
    if (panel.open) void refresh()
  })
  document.addEventListener('visibilitychange', refresh)
  void refresh()
  setInterval(refresh, 4000)
}
