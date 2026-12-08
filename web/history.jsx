import React, { useEffect, useState } from 'react'

function Differences({ rows }) {
  return (
    <dl className="judgment-diff">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>
            {row.before.length > 0 && (
              <div>
                <small>이전</small>
                <span>{row.before.join(' / ')}</span>
              </div>
            )}
            {row.after.length > 0 && (
              <div>
                <small>지금</small>
                <span>{row.after.join(' / ')}</span>
              </div>
            )}
            {!row.after.length && (
              <div>
                <small>지금</small>
                <span>이 판단에서 제외했어요.</span>
              </div>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
export function ChangeHistory({ api, profile, board, draft, refs, revision }) {
  const [target, setTarget] = useState(String(board?.number || ''))
  const [versions, setVersions] = useState([]),
    [report, setReport] = useState(null),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0)
  const id = profile.id,
    current = draft ? 'draft' : target
  useEffect(() => {
    let active = true
    setError('')
    setReport(null)
    const path = '/profiles/' + id
    Promise.all([
      api(path + '/changes/' + current),
      draft ? Promise.resolve([]) : api(path + '/versions'),
    ])
      .then(([change, list]) => {
        if (active) {
          setReport(change)
          setVersions(list)
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [api, id, current, draft, revision, retry])
  if (error)
    return (
      <p role="alert" className="message">
        {error}{' '}
        <button className="link" onClick={() => setRetry(retry + 1)}>
          변화 다시 읽기
        </button>
      </p>
    )
  if (
    !report ||
    (draft &&
      !report.from &&
      !report.entries.some((e) => e.question || e.title === '사용자가 고친 표현'))
  )
    return null
  return (
    <section className="sheet history" aria-label="해석 변화">
      <div className="section-title">
        <h2>해석의 변화</h2>
        {!draft && versions.length > 1 && (
          <label>
            저장 버전{' '}
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {versions.map((v) => (
                <option key={v.number} value={v.number}>
                  버전 {v.number}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="history-range">
        {report.from ? '버전 ' + report.from : '첫 기록'} → {draft ? '저장 전' : '버전 ' + target}
      </p>
      {report.changes.length > 0 ? (
        <Differences rows={report.changes} />
      ) : (
        <p>
          {report.entries.length
            ? '자료를 보탰고, 확인한 뜻과 미정인 점은 그대로예요.'
            : '이번에 달라진 판단이 없어요.'}
        </p>
      )}
      {report.legacy && (
        <p className="hint">이전 형식으로 저장한 보드예요. 당시 저장된 판단을 비교했어요.</p>
      )}
      {report.entries.length > 0 && (
        <details className="history-log">
          <summary>어떤 자료와 답이 판단을 바꿨나요?</summary>
          <ol>
            {report.entries.map((e, i) => {
              const src = e.asset_id
                ? '/v1/discovery-sessions/' + profile.session_id + '/assets/' + e.asset_id
                : refs.find((r) => r.id === e.reference_id)?.image
              return (
                <li key={e.event_id + '-' + i}>
                  {src && <img src={src} alt="이 기록에 연결된 장면" loading="lazy" />}
                  <b>{e.title}</b>
                  {e.question && <p>받은 질문 · {e.question}</p>}
                  {e.text && <p>{e.text}</p>}
                  {e.changes.length ? (
                    <Differences rows={e.changes} />
                  ) : (
                    <small>현재 판단을 유지했어요.</small>
                  )}
                </li>
              )
            })}
          </ol>
        </details>
      )}
    </section>
  )
}
