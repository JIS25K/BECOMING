'use strict'
const statuses = { todo: '예정', doing: '진행 중', verify: '검증 대기', done: '완료' }
const icons = { todo: '○', doing: '◐', verify: '◇', done: '✓' }
const byId = (id) => document.getElementById(id)
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
function node(tag, text, className) {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (className) el.className = className
  return el
}
let last
const filter = byId('filter')
const unfolded = new Set()

function drawTasks() {
  const groups = []
  for (const sprint of last.sprints) {
    const items = sprint.items.filter((i) => filter.value === 'all' || i.status === filter.value)
    if (!items.length) continue
    const section = node('section', undefined, 'sprint'),
      head = node('header'),
      title = node('div')
    title.append(node('p', sprint.name, 'sprint-label'), node('h3', sprint.title))
    head.append(
      title,
      node(
        'span',
        sprint.items.filter((i) => i.status === 'done').length +
          ' / ' +
          sprint.items.length +
          ' 완료',
        'subtle',
      ),
    )
    const list = node('ul', undefined, 'rows')
    for (const item of items) {
      const row = node('li'),
        details = node('details'),
        summary = node('summary'),
        check = node('span', icons[item.status], 'check')
      check.setAttribute('aria-hidden', 'true')
      summary.append(
        check,
        node('span', item.title, 'task-text'),
        node('span', statuses[item.status], 'state state-' + item.status),
      )
      const note = node('p', item.note, 'details')
      if (item.commit) note.append(node('code', item.commit.slice(0, 7)))
      details.open = unfolded.has(item.id)
      details.addEventListener('toggle', () => {
        if (details.open) unfolded.add(item.id)
        else unfolded.delete(item.id)
      })
      details.append(summary, note)
      row.append(details)
      list.append(row)
    }
    section.append(head, list)
    groups.push(section)
  }
  if (!groups.length) groups.push(node('p', '이 상태의 작업이 없습니다.', 'subtle'))
  byId('checklist').replaceChildren(...groups)
}
function draw(state) {
  const items = state.sprints.flatMap((s) => s.items),
    labels = new Map(items.map((i) => [i.id, i.title]))
  const counts = Object.fromEntries(
    Object.keys(statuses).map((s) => [s, items.filter((i) => i.status === s).length]),
  )
  byId('total').textContent = counts.done + ' / ' + items.length
  byId('progress').max = items.length || 1
  byId('progress').value = counts.done
  byId('counts').replaceChildren(
    ...['done', 'doing', 'verify', 'todo'].map((s) => node('span', statuses[s] + ' ' + counts[s])),
  )
  const latest = state.commits[0]
  byId('revision').textContent =
    state.branch +
    ' · ' +
    state.head.slice(0, 7) +
    (latest ? ' · ' + dateFormat.format(new Date(latest.date)) + ' 커밋' : '')
  const commits = state.commits.map((c) => {
    const row = node('li', undefined, 'commit'),
      time = node('time', dateFormat.format(new Date(c.date)), 'commit-date')
    time.dateTime = c.date
    row.append(node('code', c.sha.slice(0, 7), 'hash'), time, node('p', c.subject))
    if (c.items.length) row.append(node('small', c.items.map((id) => labels.get(id)).join(' · ')))
    return row
  })
  byId('activity').replaceChildren(...commits)
  drawTasks()
  byId('overview').hidden = false
  byId('layout').hidden = false
}
window.showSprintState = function (state) {
  byId('error').hidden = true
  if (last?.head === state.head && last.branch === state.branch) return
  last = state
  draw(state)
}
filter.addEventListener('change', () => {
  if (last) drawTasks()
})
const isFile = location.protocol === 'file:'
if (isFile) byId('home').href = 'http://127.0.0.1:4173/'
let fetching = false
function loadState() {
  if (fetching || document.hidden) return
  fetching = true
  const script = document.createElement('script')
  script.src = 'sprint-state.js?v=' + Date.now()
  script.onload = () => {
    fetching = false
    script.remove()
  }
  script.onerror = () => {
    fetching = false
    script.remove()
    const error = byId('error')
    if (error.hidden) {
      error.textContent = last
        ? '새 커밋을 확인할 수 없어 마지막 기록을 표시하고 있어요.'
        : '스프린트 기록을 불러오지 못했어요.'
      if (isFile) {
        const a = node('a', '로컬 대시보드 열기')
        a.href = 'http://127.0.0.1:4173/sprints.html'
        error.append(' ', a)
      }
    }
    error.hidden = false
  }
  document.head.append(script)
}
loadState()
setInterval(loadState, 1500)
document.addEventListener('visibilitychange', loadState)
