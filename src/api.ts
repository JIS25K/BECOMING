import { deviceTests } from './device-tests.ts'
import type { phoneAccess } from './phone.ts'
import Fastify from 'fastify'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  discover,
  directClaim,
  interpretStatement,
  objectives,
  type Objective,
  type Evidence,
  type Claim,
} from './discovery.ts'
import { sprintReader } from './sprints.ts'
import { compareBoard } from './changes.ts'
import type { Clarification, Choice } from './clarification.ts'
import { openStore, type Profile } from './store.ts'
import { maxPhotoBytes, preparePhoto, readPhoto } from './semantic.ts'
import { searchReferences, references } from './library.ts'

const hash = (s: Buffer | string) => createHash('sha256').update(s).digest('hex')
function fail(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode })
}
function string(v: unknown, label: string) {
  if (typeof v !== 'string' || !v.trim()) fail(400, label + '을 확인해 주세요.')
  return v.trim()
}
const now = () => new Date().toISOString()
function getObjective(v: unknown): Objective {
  if (v !== undefined && !objectives.includes(v as string)) fail(400, '판단 목적을 확인해 주세요.')
  return (v || 'discover') as Objective
}
function parseClaim(v: any): Claim {
  const text = string(v?.text, '직접 밝힌 표현')
  if (
    !['want', 'avoid', 'describe'].includes(v.stance) ||
    !Array.isArray(v.intents) ||
    v.intents.some((i: any) => typeof i !== 'string' || !i.trim())
  )
    fail(400, '표현의 의미를 확인해 주세요.')
  return {
    text,
    subject: string(v.subject ?? directClaim(text).subject, '대상'),
    stance: v.stance,
    intents: [...new Set<string>(v.intents)],
    context: String(v.context ?? ''),
  }
}
type Options = {
  phone?: ReturnType<typeof phoneAccess>
  folder: string
  vision?: typeof readPhoto
  visionAvailable?: boolean
  origin?: string
}
export function createApp(opts: Options) {
  const app = Fastify({ bodyLimit: 1024 * 1024 })
  const s = openStore(opts.folder)
  const vision = opts.vision ?? readPhoto
  const visionAvailable = opts.visionAvailable ?? Boolean(process.env.OPENAI_API_KEY)
  const pending = new Map<string, AbortController>()
  app.addHook('onClose', async () => {
    for (const c of pending.values()) c.abort()
    s.db.close()
  })
  app.addContentTypeParser(
    ['image/jpeg', 'image/png', 'image/webp'],
    { parseAs: 'buffer', bodyLimit: maxPhotoBytes },
    (_req, body, done) => done(null, body),
  )
  app.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff')
    reply
      .header('Referrer-Policy', 'no-referrer')
      .header('Cross-Origin-Resource-Policy', 'same-origin')
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const expected =
        opts.phone && req.raw.socket.localAddress === opts.phone.address
          ? opts.phone.origin
          : opts.origin || 'http://' + req.headers.host
      if (req.headers.origin !== expected) fail(403, '이 보드를 연 화면에서 다시 시도해 주세요.')
    }
  })
  app.setErrorHandler((err: any, _req, reply) => {
    const status = err.statusCode || 500
    reply
      .code(status)
      .send({ error: status >= 500 ? '작업을 마치지 못했어요. 다시 시도해 주세요.' : err.message })
  })
  function owner(req: any) {
    const token = /(?:^|;\s*)becoming=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
    return token ? hash(token) : ''
  }
  function profile(req: any) {
    const p = s.current(owner(req)),
      { id, sid } = req.params
    if (!p || (id && id !== p.id) || (sid && sid !== p.session_id))
      fail(404, '자료를 찾을 수 없어요.')
    return p
  }
  const latestJob = (p: Profile) =>
    s.one(
      'SELECT id,status FROM jobs WHERE profile=? AND revision=? ORDER BY rowid DESC LIMIT 1',
      p.id,
      p.version,
    ) ?? null
  function summary(p: Profile) {
    const board = s.board(p)
    if (board) delete board.comparison
    return {
      profile: p,
      board,
      result: discover(p.events),
      job: latestJob(p),
      vision_available: visionAvailable,
    }
  }
  app.get('/v1/me/current', async (req, reply) => {
    if (!owner(req)) {
      const secure =
        opts.origin?.startsWith('https:') &&
        !(opts.phone && req.raw.socket.localAddress === opts.phone.address)
          ? '; Secure'
          : ''
      reply.header(
        'Set-Cookie',
        'becoming=' +
          randomBytes(32).toString('hex') +
          '; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000' +
          secure,
      )
    }
    const p = s.current(owner(req))
    return p
      ? summary(p)
      : { profile: null, board: null, job: null, vision_available: visionAvailable }
  })
  app.post('/v1/discovery-sessions', async (req, reply) => {
    if (!owner(req)) fail(401, '보드를 다시 열어 주세요.')
    const p = s.current(owner(req)) || s.create(owner(req))
    return reply.code(201).send(summary(p))
  })
  app.get('/v1/profiles/:id', async (req) => summary(profile(req)))
  app.get('/v1/discovery-sessions/:sid', async (req) => summary(profile(req)))
  app.get('/v1/references', async (req: any) => searchReferences(String(req.query.q || '')))
  app.get('/v1/discovery-sessions/:sid/assets/:asset', async (req: any, reply) => {
    const bytes = s.photo(profile(req).id, req.params.asset)
    if (!bytes) fail(404, '사진을 찾을 수 없어요.')
    return reply.type('image/jpeg').send(bytes)
  })
  type Change = { status: number; body: any }
  function mutate(req: any, reply: any, fn: (p: Profile) => Change) {
    return s.transaction(() => {
      const p = profile(req)
      const key = string(req.headers['idempotency-key'], '요청 키')
      const signature = hash(
        [
          req.method,
          req.url,
          hash(Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body ?? {})),
          req.headers['x-vision-consent'] ?? '',
        ].join('|'),
      )
      const previous = s.one('SELECT * FROM receipts WHERE profile=? AND key=?', p.id, key)
      if (previous) {
        if (previous.signature !== signature)
          fail(409, '같은 요청 키로 다른 변경을 보낼 수 없어요.')
        return reply.code(previous.status).send(JSON.parse(previous.body))
      }
      const base = req.headers['x-base-version'] ?? req.body?.base_version
      if (!/^(0|[1-9]\d*)$/.test(String(base)) || Number(base) !== p.version)
        fail(409, '다른 화면에서 보드가 바뀌었어요. 최신 내용을 다시 열어 주세요.')
      const { status, body } = fn(p)
      if (s.one('SELECT id FROM profiles WHERE id=?', p.id))
        s.run(
          'INSERT INTO receipts VALUES(?,?,?,?,?)',
          p.id,
          key,
          signature,
          status,
          JSON.stringify(body),
        )
      return reply.code(status).send(body)
    })
  }
  app.post(
    '/v1/discovery-sessions/:sid/assets',
    { bodyLimit: maxPhotoBytes },
    async (req: any, reply) => {
      profile(req)
      if (!Buffer.isBuffer(req.body)) fail(415, 'JPEG, PNG 또는 WebP 사진을 골라 주세요.')
      const { clean, color } = await preparePhoto(req.body).catch(() =>
        fail(422, '이 사진을 읽지 못했어요. 다른 파일을 골라 주세요.'),
      )
      return mutate(req, reply, (p) => {
        const digest = hash(clean),
          old = s.one('SELECT id FROM assets WHERE profile=? AND digest=?', p.id, digest)
        if (old) {
          const existing = p.events.find((e) => e.asset_id === old.id)!
          if (!existing.vision_consent && req.headers['x-vision-consent'] === 'yes') {
            existing.vision_consent = true
            s.persist(p)
          }
          return {
            status: 200,
            body: { asset_id: old.id, event_id: existing.id, version: p.version },
          }
        }
        const asset_id = randomUUID(),
          id = randomUUID()
        s.run(
          'INSERT INTO assets VALUES(?,?,?,?,?)',
          asset_id,
          p.id,
          digest,
          s.encrypt(clean),
          color,
        )
        p.events.push({
          id,
          kind: 'photo',
          source: 'upload',
          text: '사진에서 추출한 대표색 ' + color,
          asset_id,
          created_at: now(),
          vision_consent: req.headers['x-vision-consent'] === 'yes',
        } as Evidence)
        s.persist(p)
        return { status: 201, body: { asset_id, event_id: id, version: p.version } }
      })
    },
  )
  function addEvent(req: any, p: Profile, answer: boolean) {
    const b = req.body ?? {}
    if (b.session_id && b.session_id !== p.session_id) fail(404, '세션을 찾을 수 없어요.')
    let purpose = getObjective(b.objective)
    let question: Evidence['answer']
    let choice: Choice | undefined
    if (b.choice_id !== undefined && !answer) fail(400, '현재 제안에서 선택해 주세요.')
    if (answer) {
      if (typeof b.question_id !== 'string') fail(400, '질문을 확인해 주세요.')
      const job = s.one(
        "SELECT doc FROM jobs WHERE profile=? AND id=? AND revision=? AND status='done'",
        p.id,
        b.question_id,
        p.version,
      )
      const issued = job && JSON.parse(job.doc)
      const next = issued?.result?.next
      const clarification: Clarification | undefined = next?.clarification
      if (!next || (next.kind !== 'ask' && !clarification))
        fail(409, '현재 질문을 다시 열어 주세요.')
      purpose = issued.objective
      question = {
        prompt: clarification?.prompt || next.prompt,
        basis: clarification?.basis || issued.result.assessment.supports,
        mode: clarification?.kind,
      }
      if (b.choice_id !== undefined) {
        choice = clarification?.choices.find((c) => c.id === b.choice_id)
        if (
          !choice ||
          b.claim ||
          b.skip ||
          b.supersedes ||
          b.rejects ||
          b.reference_id ||
          b.parents?.length ||
          b.text
        )
          fail(400, '이 질문에서 제안한 선택인지 확인해 주세요.')
        question.choice = choice.label
        question.selected_id = choice.id
      }
    }
    const source = answer ? 'board' : string(b.source, '출처')
    const key = string(b.source_event_id ?? req.headers['idempotency-key'], '원천 사건 키')
    const duplicate = p.events.find((e) => e.source === source && e.source_event_id === key)
    if (duplicate) return { status: 200, body: { event_id: duplicate.id, version: p.version } }
    const parents = choice
      ? [
          ...new Set([
            ...(question?.basis || []),
            ...(choice.replaces || []),
            ...(choice.link_to ? [choice.link_to] : []),
          ]),
        ]
      : (b.parents ?? [])
    if (!Array.isArray(parents) || parents.some((id) => !p.events.some((e) => e.id === id)))
      fail(400, '근거 연결을 확인해 주세요.')
    if (b.supersedes && !p.events.some((e) => e.id === b.supersedes && e.claim))
      fail(400, '교정할 표현을 찾을 수 없어요.')
    if (
      b.rejects &&
      (!parents.includes(b.rejects) || !p.events.some((e) => e.id === b.rejects && e.reading))
    )
      fail(400, '제외할 해석을 찾을 수 없어요.')
    if (b.reference_id && !references.some((r) => r.id === b.reference_id))
      fail(400, '예시 장면을 찾을 수 없어요.')
    let claim = choice?.claim || (b.claim ? parseClaim(b.claim) : undefined)
    if (!choice && !claim && (b.kind === 'statement' || answer) && !b.skip) {
      const text = string(b.text, '본인 진술')
      claim = interpretStatement(text, String(b.context ?? ''))
    }
    if (
      (b.supersedes && !claim) ||
      (answer && !b.skip && !choice && !claim && !String(b.text ?? '').trim())
    )
      fail(400, '응답할 표현을 적어 주세요.')
    if (b.skip && claim) fail(400, '응답 형식을 확인해 주세요.')
    const e: Evidence = {
      id: randomUUID(),
      kind: answer ? 'feedback' : string(b.kind, '유형'),
      source,
      source_event_id: key,
      created_at: now(),
      text: String(b.text ?? claim?.text ?? ''),
      parents,
      claim,
      rejects: b.rejects,
      supersedes: b.supersedes,
      reference_id: choice?.reference_id || b.reference_id,
      answer: question,
      replaces: choice?.replaces,
      link_to: choice?.link_to,
      skip: b.skip === true,
      inconclusive_for: answer && !choice && !claim && !b.skip ? purpose : undefined,
      deferred_for: b.skip ? purpose : undefined,
    }
    if (e.supersedes) {
      const old = p.events.find((item) => item.id === e.supersedes)!
      if (old.retired) fail(409, '이미 교정한 표현이에요. 최신 표현을 확인해 주세요.')
      old.retired = true
    }
    p.events.push(e)
    s.persist(p)
    return { status: 201, body: { event_id: e.id, version: p.version } }
  }
  app.post('/v1/profiles/:id/evidence', async (req, reply) =>
    mutate(req, reply, (p) => addEvent(req, p, false)),
  )
  app.post('/v1/profiles/:id/answers', async (req, reply) =>
    mutate(req, reply, (p) => addEvent(req, p, true)),
  )
  async function work(ownerId: string, jobId: string, revision: number, objective: Objective) {
    const controller = new AbortController()
    pending.set(jobId, controller)
    try {
      function current() {
        const p = s.current(ownerId)
        return p?.version === revision &&
          s.one('SELECT status FROM jobs WHERE id=?', jobId)?.status === 'running'
          ? p
          : null
      }
      const p = current()
      if (!p) return
      const warnings: string[] = []
      const readings = new Map()
      for (const e of p.events) {
        if (!e.asset_id || !e.vision_consent || e.reading) continue
        if (
          controller.signal.aborted ||
          s.one('SELECT status FROM jobs WHERE id=?', jobId)?.status !== 'running'
        )
          return
        const bytes = s.photo(p.id, e.asset_id)
        if (!bytes) continue
        try {
          if (!visionAvailable) throw new Error('unavailable')
          const reading = await vision(e.id, bytes, controller.signal)
          if (reading.ref !== e.id || !reading.detail?.trim()) throw new Error('invalid_reading')
          readings.set(e.id, reading)
        } catch {
          warnings.push(e.id)
        }
      }
      s.transaction(() => {
        const fresh = current()
        if (!fresh) return
        for (const e of fresh.events)
          if (readings.has(e.id)) {
            e.reading = readings.get(e.id)
            e.reading_at = now()
            e.reading_after = fresh.events.at(-1)?.id
          }
        s.run('UPDATE profiles SET doc=? WHERE id=?', JSON.stringify(fresh), fresh.id)
        const result = discover(fresh.events, objective)
        const doc = {
          objective,
          result,
          warnings,
          question_id: result.next.kind === 'ask' || result.next.clarification ? jobId : null,
        }
        s.run("UPDATE jobs SET status='done',doc=? WHERE id=?", JSON.stringify(doc), jobId)
      })
    } catch {
      if (!controller.signal.aborted)
        s.run("UPDATE jobs SET status='interrupted' WHERE id=? AND status='running'", jobId)
    } finally {
      pending.delete(jobId)
    }
  }
  app.post('/v1/profiles/:id/analysis', async (req: any, reply) =>
    mutate(req, reply, (p) => {
      const objective = getObjective(req.body?.objective),
        ids = req.body?.evidence_ids ?? []
      if (!Array.isArray(ids) || ids.some((id: string) => !p.events.some((e) => e.id === id)))
        fail(400, '근거 참조를 확인해 주세요.')
      const active = s.one(
        "SELECT id FROM jobs WHERE profile=? AND revision=? AND status='running' AND doc=?",
        p.id,
        p.version,
        JSON.stringify({ objective }),
      )
      if (active) return { status: 202, body: { job_id: active.id } }
      const id = randomUUID(),
        ownerId = owner(req)
      s.run(
        'INSERT INTO jobs VALUES(?,?,?,?,?,?)',
        id,
        p.id,
        ownerId,
        p.version,
        'running',
        JSON.stringify({ objective }),
      )
      setImmediate(() => void work(ownerId, id, p.version, objective))
      return { status: 202, body: { job_id: id } }
    }),
  )
  app.get('/v1/jobs/:job', async (req: any) => {
    const row = s.one(
      'SELECT id,status,doc FROM jobs WHERE id=? AND owner=?',
      req.params.job,
      owner(req),
    )
    if (!row) fail(404, '작업을 찾을 수 없어요.')
    return { id: row.id, status: row.status, ...JSON.parse(row.doc) }
  })
  app.get('/v1/profiles/:id/versions', async (req) => {
    const p = profile(req)
    return s.db.prepare('SELECT number FROM boards WHERE profile=? ORDER BY number DESC').all(p.id)
  })
  app.get('/v1/profiles/:id/changes/:target', async (req: any) => {
    const p = profile(req)
    const target = req.params.target
    if (target === 'draft') return compareBoard(s.board(p), p.events, 'discover')
    if (!/^[1-9]\d*$/.test(target) || !Number.isSafeInteger(Number(target)))
      fail(404, '저장 버전을 찾을 수 없어요.')
    const board = s.board(p, Number(target))
    if (!board) fail(404, '저장 버전을 찾을 수 없어요.')
    return (
      board.comparison ??
      compareBoard(s.board(p, board.number - 1), board.events, board.objective, board.result, true)
    )
  })
  app.post('/v1/profiles/:id/versions', async (req: any, reply) =>
    mutate(req, reply, (p) => {
      const saved = s.saveBoard(p, getObjective(req.body?.objective))
      return { status: 201, body: { number: saved.number, version: p.version } }
    }),
  )
  function remove(req: any, reply: any, which: 'asset' | 'event' | 'profile') {
    return mutate(req, reply, (p) => {
      const e =
        which === 'asset'
          ? p.events.find((e) => e.asset_id === req.params.asset)
          : p.events.find((e) => e.id === req.params.event)
      if (which !== 'profile' && !e) fail(404, '자료를 찾을 수 없어요.')
      for (const job of s.db
        .prepare("SELECT id FROM jobs WHERE profile=? AND status='running'")
        .all(p.id))
        pending.get(String(job.id))?.abort()
      if (which === 'profile') s.run('DELETE FROM profiles WHERE id=?', p.id)
      else s.withdraw(p, e!.id)
      const id = randomUUID()
      s.run('INSERT INTO jobs VALUES(?,?,?,?,?,?)', id, null, owner(req), 0, 'done', '{}')
      return { status: 202, body: { job_id: id } }
    })
  }
  app.delete('/v1/discovery-sessions/:sid/assets/:asset', async (req, reply) =>
    remove(req, reply, 'asset'),
  )
  app.delete('/v1/profiles/:id/evidence/:event', async (req, reply) => remove(req, reply, 'event'))
  app.delete('/v1/profiles/:id', async (req, reply) => remove(req, reply, 'profile'))
  deviceTests(app, s.db, opts.phone)
  const readSprints = sprintReader(process.cwd())
  app.get('/sprint-state.js', async (_req, reply) =>
    reply.type('text/javascript; charset=utf-8').send(await readSprints()),
  )
  const files = new Map([
    ['/', ['public/index.html', 'text/html; charset=utf-8']],
    ['/app.js', ['.local/ui/app.js', 'text/javascript']],
    ['/sprints.html', ['public/sprints.html', 'text/html; charset=utf-8']],
    ['/client-id.js', ['public/client-id.js', 'text/javascript']],
    ['/device-test.js', ['public/device-test.js', 'text/javascript']],
    ['/sprints.css', ['public/sprints.css', 'text/css']],
    ['/sprints.js', ['public/sprints.js', 'text/javascript']],
    ['/mark.webp', ['public/mark.webp', 'image/webp']],
    ['/studio.css', ['public/studio.css', 'text/css']],
    ...references.map((r) => [r.image, ['public' + r.image, 'image/webp']] as [string, string[]]),
  ])
  for (const [url, [path, type]] of files)
    app.get(url, async (_req, reply) => {
      reply.header(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      )
      return reply.type(type).send(await readFile(resolve(path)))
    })
  return app
}
