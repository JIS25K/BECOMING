import { clientId } from '../public/client-id.js'
import { ChangeHistory } from './history.jsx'
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PendingPhotos, photoEntry, photoBlob } from './photos.jsx'

const intentLabels = { view: '보기 좋아요', admire: '동경해요', self_goal: '직접 해보고 싶어요' }
const emptyDraft = () => ({ text: '', stance: 'auto', intents: [], parents: [], supersedes: null })
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function api(path, options) {
  const response = await fetch('/v1' + path, options)
  const data = await response.json()
  if (!response.ok)
    throw Object.assign(Error(data.error || '요청을 마치지 못했어요.'), { status: response.status })
  return data
}
function Icon({ name }) {
  const paths = {
    plus: 'M12 5v14 M5 12h14',
    arrow: 'M4 12h15 M13 6l6 6-6 6',
    photo: 'M3 5h18v14H3z M3 16l6-6 4 4 3-3 5 5 M15 9h.01',
    pen: 'm5 16-1 4 4-1L20 7l-3-3z',
    lock: 'M6 10h12v10H6z M8 10V7a4 4 0 0 1 8 0v3',
    up: 'M5 19h14 M12 16V4 M7 9l5-5 5 5',
  }
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
function App() {
  const [data, setData] = useState(null),
    [refs, setRefs] = useState([]),
    [tab, setTab] = useState('collect')
  const [items, setItems] = useState([]),
    [draft, setDraft] = useState(emptyDraft),
    [writing, setWriting] = useState(false)
  const [consent, setConsent] = useState(false),
    [job, setJob] = useState(null),
    [busy, setBusy] = useState(''),
    [error, setError] = useState('')
  const [deleteId, setDeleteId] = useState(''),
    [notice, setNotice] = useState(''),
    [opening, setOpening] = useState(true)
  const file = useRef(),
    editor = useRef(),
    guard = useRef(false)
  const p = data?.profile,
    board = data?.board,
    result = job?.result || data?.result
  async function refresh() {
    const d = await api('/me/current')
    setData(d)
    return d
  }
  async function poll(id) {
    for (;;) {
      const j = await api('/jobs/' + id)
      if (j.status === 'done') {
        setJob(j)
        return j
      }
      if (j.status !== 'running')
        throw Error('자료가 바뀌었거나 해석이 중단됐어요. 다시 살펴봐 주세요.')
      await wait(300)
    }
  }
  async function open() {
    setOpening(true)
    setError('')
    try {
      const d = await refresh()
      setRefs(await api('/references'))
      setTab(d.board ? 'board' : d.profile?.events?.length ? 'review' : 'collect')
      if (d.job && ['running', 'done'].includes(d.job.status)) {
        await poll(d.job.id)
        await refresh()
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setOpening(false)
    }
  }
  useEffect(() => {
    void open()
  }, [])
  function go(t) {
    setTab(t)
    setWriting(false)
    setDraft(emptyDraft())
    setNotice('')
    setError('')
    setDeleteId('')
    window.scrollTo({ top: 0 })
  }
  function action(fn, label) {
    return async () => {
      if (guard.current) return
      guard.current = true
      setBusy(label)
      setError('')
      setNotice('')
      try {
        await fn()
      } catch (err) {
        setError(err.message)
        if (err.status === 409) {
          setJob(null)
          await refresh().catch(() => {})
        }
      } finally {
        guard.current = false
        setBusy('')
      }
    }
  }
  async function ensure() {
    return p || (await api('/discovery-sessions', { method: 'POST' })).profile
  }
  async function change(profile, path, body, method = 'POST', extra = {}) {
    const binary = body instanceof Blob
    return api(path, {
      method,
      headers: {
        'Content-Type': binary ? body.type : 'application/json',
        'Idempotency-Key': clientId(),
        'X-Base-Version': String(profile.version),
        ...extra,
      },
      body: binary ? body : JSON.stringify(body ?? {}),
    })
  }
  async function analyze(profile) {
    const { job_id } = await change(profile, '/profiles/' + profile.id + '/analysis', {
      objective: 'discover',
      evidence_ids: [],
    })
    await poll(job_id)
    await refresh()
    setTab('review')
  }
  async function addFiles(files) {
    const incoming = await Promise.all(Array.from(files, photoEntry))
    setItems((prev) => [...prev, ...incoming])
  }
  async function upload() {
    const profile = { ...(await ensure()) }
    let uploaded = false,
      failures = false
    for (const item of items.filter((i) => i.img)) {
      try {
        const blob = await photoBlob(item)
        const r = await change(
          profile,
          '/discovery-sessions/' + profile.session_id + '/assets',
          blob,
          'POST',
          { 'X-Vision-Consent': consent ? 'yes' : 'no' },
        )
        profile.version = r.version
        uploaded = true
        URL.revokeObjectURL(item.url)
        setItems((prev) => prev.filter((i) => i.id !== item.id))
      } catch (err) {
        if (err.status === 409) throw err
        failures = true
        setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, error: err.message } : i)))
      }
    }
    if (uploaded) {
      await refresh()
      await analyze(profile)
    }
    if (failures || items.some((i) => !i.img))
      setNotice('읽지 못한 사진은 수집 화면에서 교체할 수 있어요.')
  }
  async function addReference(r) {
    const profile = { ...(await ensure()) }
    const res = await change(profile, '/profiles/' + profile.id + '/evidence', {
      kind: 'content',
      source: 'studio-library',
      source_event_id: r.id,
      reference_id: r.id,
      text: r.title,
    })
    profile.version = res.version
    await analyze(profile)
  }
  async function choose(option) {
    const profile = { ...(await ensure()) }
    const r = await change(profile, '/profiles/' + profile.id + '/answers', {
      question_id: job.question_id,
      choice_id: option.id,
    })
    profile.version = r.version
    await analyze(profile)
  }
  function write(e = null, parent = null, answering = false) {
    setDraft(
      e
        ? { ...e.claim, parents: e.parents || [], supersedes: e.id }
        : {
            ...emptyDraft(),
            parents: parent ? [parent] : [],
            questionId: answering ? job?.question_id : undefined,
          },
    )
    setWriting(true)
    setTimeout(() => editor.current?.focus(), 20)
  }
  async function submit() {
    const profile = { ...(await ensure()) },
      answer = draft.questionId && draft.questionId === job?.question_id && !draft.supersedes
    const r = await change(
      profile,
      '/profiles/' + profile.id + (answer ? '/answers' : '/evidence'),
      {
        kind: 'statement',
        source: 'board',
        text: draft.text.trim(),
        context: draft.context || '',
        claim:
          draft.stance === 'auto' && !draft.intents.length && !draft.supersedes
            ? undefined
            : {
                text: draft.text.trim(),
                subject: draft.subject || undefined,
                stance: draft.stance === 'auto' ? 'describe' : draft.stance,
                intents: draft.intents,
                context: draft.context || '',
              },
        supersedes: draft.supersedes,
        parents: draft.parents,
        question_id: answer ? job.question_id : undefined,
      },
    )
    profile.version = r.version
    setWriting(false)
    setDraft(emptyDraft())
    await analyze(profile)
  }
  async function skip() {
    const profile = { ...(await ensure()) }
    const q = job?.question_id
    const r = await change(profile, '/profiles/' + profile.id + (q ? '/answers' : '/evidence'), {
      kind: 'feedback',
      source: 'board',
      skip: true,
      question_id: q,
    })
    profile.version = r.version
    await analyze(profile)
  }
  async function save() {
    const profile = await ensure()
    await change(profile, '/profiles/' + profile.id + '/versions', {})
    setJob(null)
    await refresh()
    go('board')
    setNotice('이 브라우저에 보드를 저장했어요.')
  }
  async function remove(id) {
    const path = '/profiles/' + p.id + (id === 'all' ? '' : '/evidence/' + id)
    await change(p, path, {}, 'DELETE')
    setJob(null)
    setDeleteId('')
    const d = await refresh()
    if (!d.profile) {
      setItems([])
      setWriting(false)
      setTab('collect')
    } else if (tab === 'review') await analyze(d.profile)
    setNotice('삭제했어요.')
  }
  async function rejectReading(id) {
    await change(p, '/profiles/' + p.id + '/evidence', {
      source: 'board',
      kind: 'feedback',
      rejects: id,
      parents: [id],
    })
    const d = await refresh()
    await analyze(d.profile)
    setNotice('이 해석을 보드에서 제외했어요.')
  }
  const clarification = result?.next.clarification
  const form = writing && (
    <form
      className="form-panel"
      onSubmit={(e) => {
        e.preventDefault()
        void action(submit, '표현을 반영하는 중')()
      }}
    >
      <label htmlFor="meaning">{draft.supersedes ? '표현 고치기' : '내가 느낀 점'}</label>
      <textarea
        id="meaning"
        ref={editor}
        value={draft.text}
        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
        placeholder="예를 들어, 옷보다 빛이 만드는 고요한 느낌이 좋아요."
        required
      />
      <fieldset>
        <legend>이 표현을 어떻게 남길까요?</legend>
        {[
          ['auto', '내 말 그대로'],
          ['want', '간직하고 싶어요'],
          ['avoid', '피하고 싶어요'],
        ].map(([v, t]) => (
          <label key={v}>
            <input
              type="radio"
              checked={draft.stance === v}
              onChange={() => setDraft({ ...draft, stance: v })}
            />{' '}
            {t}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>
          나에게 어떤 의미인가요? <small>선택 사항 · 복수 선택</small>
        </legend>
        {Object.entries(intentLabels).map(([v, t]) => (
          <label key={v}>
            <input
              type="checkbox"
              checked={draft.intents.includes(v)}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  intents: e.target.checked
                    ? [...draft.intents, v]
                    : draft.intents.filter((i) => i !== v),
                })
              }
            />{' '}
            {t}
          </label>
        ))}
      </fieldset>
      <details>
        <summary>대상과 상황 덧붙이기</summary>
        <label>
          어떤 요소인가요?{' '}
          <input
            value={draft.subject || ''}
            onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
            placeholder="예: 부드러운 빛"
          />
        </label>
        <label>
          어떤 상황인가요?{' '}
          <input
            value={draft.context || ''}
            onChange={(e) => setDraft({ ...draft, context: e.target.value })}
            placeholder="예: 집에서 쉴 때"
          />
        </label>
      </details>
      <div className="actions">
        <button className="primary" disabled={!!busy || !draft.text.trim()}>
          표현 반영
        </button>
        <button type="button" className="plain" onClick={() => setWriting(false)}>
          취소
        </button>
      </div>
    </form>
  )
  function refSrc(e) {
    return e.asset_id
      ? '/v1/discovery-sessions/' + p.session_id + '/assets/' + e.asset_id
      : refs.find((r) => r.id === e.reference_id)?.image
  }
  function evidenceList(events, out, editing) {
    const media = events.filter((e) => e.asset_id || e.reference_id)
    const active = new Set(out.confirmed),
      conflicts = new Set(out.assessment.conflicts)
    const undecided = new Set(out.undecided || [])
    const claims = events.filter(
      (e) => active.has(e.id) || conflicts.has(e.id) || undecided.has(e.id),
    )
    return (
      <>
        {media.length > 0 && (
          <section className="sheet">
            <h2>간직한 장면</h2>
            <div className="tiles">
              {media.map((e, i) => (
                <article key={e.id}>
                  <img src={refSrc(e)} alt={e.reference_id ? e.text : '내 레퍼런스 ' + (i + 1)} />
                  <b>{e.reference_id ? e.text : '내 레퍼런스 ' + (i + 1)}</b>
                  <small>{e.reference_id ? 'BECOMING · AI 생성 예시' : e.text}</small>
                  {out.readings
                    .filter((r) => r.ref === e.id)
                    .map((r) => (
                      <div className="reading" key={r.ref}>
                        <small>AI가 읽은 장면</small>
                        <p>{r.detail}</p>
                        <p>{r.impression}</p>
                        <small>{r.uncertainty}</small>
                        {editing && (
                          <button
                            className="link"
                            onClick={action(() => rejectReading(e.id), '해석 제외 중')}
                          >
                            이 해석 제외
                          </button>
                        )}
                      </div>
                    ))}
                  {editing && (
                    <div className="tools">
                      <button onClick={() => write(null, e.id)}>이 장면에 내 뜻 남기기</button>
                      <button onClick={() => setDeleteId(e.id)}>자료 삭제</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
        {events.some((e) => !e.claim && !e.asset_id && !e.reference_id && e.text) && (
          <section className="sheet">
            <h2>기록한 단서</h2>
            {events
              .filter((e) => !e.claim && !e.asset_id && !e.reference_id && e.text)
              .map((e) => (
                <article className="statement" key={e.id}>
                  <small>{e.source === 'board' ? '내가 적은 기록' : e.source}</small>
                  <p>{e.text}</p>
                  {editing && (
                    <button className="link" onClick={() => setDeleteId(e.id)}>
                      자료 삭제
                    </button>
                  )}
                </article>
              ))}
          </section>
        )}
        {claims.length > 0 && (
          <section className="sheet">
            <h2>내가 남긴 표현</h2>
            {claims.map((e) => (
              <article className="statement" key={e.id}>
                <small>
                  {undecided.has(e.id)
                    ? '아직 미정'
                    : conflicts.has(e.id)
                      ? '맥락 확인 중'
                      : e.claim.stance === 'describe'
                        ? '내 표현'
                        : e.claim.stance === 'avoid'
                          ? '피하고 싶은 느낌'
                          : '간직하고 싶은 느낌'}{' '}
                  · 직접 밝힌 뜻
                </small>
                <p>{e.claim.text}</p>
                {e.claim.context && <small>{e.claim.context}</small>}
                {(
                  out.connections?.filter((c) => c.claim_id === e.id).map((c) => c.scene_id) ||
                  e.parents ||
                  []
                ).map((id) => {
                  const index = media.findIndex((m) => m.id === id)
                  return index < 0 ? null : (
                    <small key={id}>
                      연결한 장면 ·{' '}
                      {media[index].reference_id ? media[index].text : '내 레퍼런스 ' + (index + 1)}
                    </small>
                  )
                })}
                {e.claim.intents.length > 0 && (
                  <small>{e.claim.intents.map((i) => intentLabels[i] || i).join(' · ')}</small>
                )}
                {editing && (
                  <div className="tools">
                    <button onClick={() => write(e)}>표현 고치기</button>
                    <button onClick={() => setDeleteId(e.id)}>표현 삭제</button>
                  </div>
                )}
              </article>
            ))}
          </section>
        )}
      </>
    )
  }
  const review = tab === 'review' && !!p && result
  const lib = (
    <section className="library">
      <div className="section-title">
        <h2>장면 둘러보기</h2>
        <span>AI 생성 레퍼런스</span>
      </div>
      <p>같은 리본도 빛에 따라 다르게 보여요. 끌리는 장면을 골라 보세요.</p>
      <div className="library-grid">
        {refs.map((r) => (
          <button
            key={r.id}
            disabled={!!busy}
            onClick={action(() => addReference(r), '장면을 살펴보는 중')}
          >
            <img src={r.image} alt={r.title} />
            <span>
              {r.title}
              <Icon name="arrow" />
            </span>
          </button>
        ))}
      </div>
    </section>
  )
  return (
    <>
      <header>
        <div className="bar">
          <a href="/" className="brand" aria-label="BECOMING 홈">
            <img src="/mark.webp" alt="" />
            BECOMING
          </a>
          <nav aria-label="메인 메뉴">
            <button
              aria-current={tab !== 'board' ? 'page' : undefined}
              disabled={!!busy}
              onClick={() => go('collect')}
            >
              레퍼런스 수집
            </button>
            <button
              aria-current={tab === 'board' ? 'page' : undefined}
              disabled={!!busy}
              onClick={() => go('board')}
            >
              내 보드
            </button>
          </nav>
        </div>
      </header>
      <main aria-busy={!!busy || opening}>
        {new URLSearchParams(location.search).has('device-test') && (
          <p className="hint">
            <a href="/sprints.html#device-test">실기기 체크리스트로 돌아가기</a>
          </p>
        )}
        {error && (
          <div role="alert" className="message">
            {error}{' '}
            <button className="link" onClick={() => void open()}>
              다시 열기
            </button>
          </div>
        )}
        {notice && (
          <p role="status" className="message">
            {notice}
          </p>
        )}
        {busy && (
          <p role="status" className="message">
            {busy}…
          </p>
        )}
        {opening ? (
          <p>보드를 여는 중…</p>
        ) : tab === 'collect' ? (
          <>
            <div className="intro">
              <h1>
                마음에 남은 장면<span>.</span>
              </h1>
              <p>끌리는 사진이나 표현을 모아, 나만의 추구미 보드를 만들어 보세요.</p>
            </div>
            <div className="spread">
              <div
                className="collect-panel"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  if (!busy) void addFiles(e.dataTransfer.files)
                }}
              >
                <div className="upload-symbol">
                  <Icon name="photo" />
                </div>
                <h2>레퍼런스 가져오기</h2>
                <p>사진을 끌어 놓거나 기기에서 선택하세요.</p>
                <input
                  type="file"
                  hidden
                  multiple
                  ref={file}
                  aria-label="레퍼런스 사진"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    void addFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
                <button className="primary" disabled={!!busy} onClick={() => file.current.click()}>
                  <Icon name="plus" />
                  사진 고르기
                </button>
                <small>JPG · PNG · WebP</small>
                <div className="divider"></div>
                <button className="plain" disabled={!!busy} onClick={() => write()}>
                  <Icon name="pen" />
                  글로 시작하기
                </button>
              </div>
              {lib}
            </div>
            {form}
            {items.length > 0 && (
              <section className="sheet">
                <h2>보낼 사진 확인</h2>
                <PendingPhotos items={items} setItems={setItems} disabled={!!busy} />
                <p className="hint">
                  선택한 사진은 개인 보드에 보관해요. 계정이나 얼굴 등 가리고 싶은 부분은 먼저 잘라
                  주세요.
                </p>
                {data?.vision_available && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />{' '}
                    선택한 사진을 OpenAI에 보내 빛·질감·전체 인상을 해석해요 (선택).
                  </label>
                )}
                <button
                  className="primary"
                  disabled={!!busy || !items.some((i) => i.img)}
                  onClick={action(upload, '사진을 살펴보는 중')}
                >
                  사진으로 이어가기 <Icon name="arrow" />
                </button>
              </section>
            )}
            <div className="footline">
              <span>
                <Icon name="lock" /> 같은 브라우저에서 이어가는 비공개 보드
              </span>
              <button
                className="link"
                disabled={!!busy}
                onClick={action(async () => analyze(await ensure()), '보드를 여는 중')}
              >
                {p?.events.length ? '현재 자료 살펴보기' : '빈 보드로 시작하기'} ↗
              </button>
            </div>
          </>
        ) : review ? (
          <>
            <div className="intro">
              <h1>
                내 장면의 의미<span>.</span>
              </h1>
              <p>{result.assessment.reason}</p>
            </div>
            {job?.warnings?.length > 0 && (
              <p className="message">
                일부 사진의 AI 해석을 받지 못했어요. 사진과 직접 남긴 뜻은 보관할 수 있어요.{' '}
                <button
                  className="link"
                  disabled={!!busy}
                  onClick={action(() => analyze(p), '다시 해석하는 중')}
                >
                  해석 재시도
                </button>
              </p>
            )}
            <ChangeHistory
              key={'draft-' + p.id}
              api={api}
              profile={p}
              board={board}
              draft
              refs={refs}
              revision={p.version + '-' + (job?.id || '')}
            />
            {evidenceList(p.events, result, true)}
            <section className="sheet">
              <h2>
                {
                  {
                    present: '지금 확인한 방향',
                    ask: '조금 더 알고 싶은 점',
                    wait: '미정으로 남긴 점',
                    seek_reference: '다음 단서 찾기',
                  }[result.next.kind]
                }
              </h2>
              <p>
                {clarification?.prompt ||
                  result.next.prompt ||
                  (result.next.kind === 'present'
                    ? '직접 밝힌 기준을 보드에 담을 수 있어요.'
                    : result.assessment.unknowns.join(' · '))}
              </p>
              {result.next.kind === 'present' &&
                result.assessment.unknowns.map((u) => (
                  <p className="hint" key={u}>
                    미정 · {u}
                  </p>
                ))}
              {clarification && !writing && (
                <div className="clarification">
                  <p>{clarification.reason}</p>
                  {clarification.kind !== 'impressions' &&
                    clarification.basis.map((id) => {
                      const e = p.events.find((e) => e.id === id)
                      return e && (e.asset_id || e.reference_id) ? (
                        <img
                          className="basis-photo"
                          key={id}
                          src={refSrc(e)}
                          alt="이번 질문의 근거 장면"
                        />
                      ) : null
                    })}
                  <div className="choice-grid">
                    {clarification.choices.map((option) => {
                      const ref = refs.find((r) => r.id === option.reference_id)
                      const own = p.events.find((e) => e.id === option.preview_id)
                      const image = ref?.image || (own && refSrc(own))
                      return (
                        <button
                          key={option.id}
                          disabled={!!busy || !job?.question_id}
                          onClick={action(() => choose(option), '선택을 반영하는 중')}
                        >
                          {image && <img src={image} alt="" />}
                          <span>{option.label}</span>
                          {ref && <small>{ref.credit}</small>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {!writing && (
                <div className="actions">
                  <button
                    className="outline"
                    disabled={!!busy}
                    onClick={() =>
                      write(
                        null,
                        clarification?.kind === 'connection' ? clarification.basis[0] : null,
                        true,
                      )
                    }
                  >
                    내 뜻 적기
                  </button>
                  {(result.next.kind === 'ask' || clarification) && (
                    <button
                      className="plain"
                      disabled={!!busy}
                      onClick={action(skip, '보류하는 중')}
                    >
                      지금은 건너뛰기
                    </button>
                  )}
                  {result.next.kind === 'seek_reference' && (
                    <button className="plain" onClick={() => go('collect')}>
                      장면 둘러보기
                    </button>
                  )}
                </div>
              )}
              {form}
            </section>
            <div className="end-actions">
              <p className="hint">
                <Icon name="lock" /> 이 기기와 브라우저에 연결돼요. 쿠키를 지우면 다시 열기
                어려워요.
              </p>
              <button
                className="primary"
                disabled={!!busy || writing}
                onClick={action(save, '보드를 저장하는 중')}
              >
                내 보드 저장 <Icon name="arrow" />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="intro">
              <h1>
                나의 추구미 보드<span>.</span>
              </h1>
              <p>
                {board
                  ? '간직한 장면과 그때의 내 표현을 다시 살펴보세요.'
                  : '첫 장면이나 마음에 남은 표현을 담아 보세요.'}
              </p>
            </div>
            {board ? (
              <>
                <div className="board-meta">
                  <span>
                    <Icon name="lock" /> 비공개 보드
                  </span>
                  <span>
                    {new Date(board.saved_at).toLocaleDateString('ko-KR')} 저장 · 버전{' '}
                    {board.number}
                  </span>
                </div>
                <ChangeHistory
                  key={p.id + '-' + board.number}
                  api={api}
                  profile={p}
                  board={board}
                  draft={false}
                  refs={refs}
                  revision={p.version}
                />
                {evidenceList(board.events, board.result, false)}
                {board.result.assessment.unknowns.length > 0 && (
                  <section className="sheet">
                    <h2>아직 열린 질문</h2>
                    <p>{board.result.assessment.unknowns.join(' · ')}</p>
                  </section>
                )}
                <div className="actions">
                  <button
                    className="primary"
                    onClick={action(() => analyze(p), '자료를 불러오는 중')}
                  >
                    보드 이어서 편집
                  </button>
                  <button className="outline" onClick={() => go('collect')}>
                    자료 추가
                  </button>
                  <button className="plain" onClick={() => setDeleteId('all')}>
                    보드 삭제
                  </button>
                </div>
              </>
            ) : (
              <section className="empty">
                <p>아직 저장한 보드가 없어요.</p>
                <button className="primary" onClick={() => go('collect')}>
                  레퍼런스 수집으로
                </button>
              </section>
            )}
          </>
        )}
        {deleteId && (
          <section role="alertdialog" aria-label="삭제 확인" className="sheet">
            <h2>{deleteId === 'all' ? '보드를 삭제할까요?' : '이 자료를 삭제할까요?'}</h2>
            <p>저장된 버전에서도 관련 자료가 지워져요.</p>
            <div className="actions">
              <button
                className="primary"
                disabled={!!busy}
                onClick={action(() => remove(deleteId), '삭제하는 중')}
              >
                삭제 확인
              </button>
              <button className="plain" onClick={() => setDeleteId('')}>
                취소
              </button>
            </div>
          </section>
        )}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
