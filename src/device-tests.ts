import type { DatabaseSync } from 'node:sqlite'
import type { FastifyInstance } from 'fastify'
import { currentRevision } from './sprints.ts'
import type { phoneAccess } from './phone.ts'

export const deviceSteps = [
  {
    id: 'open',
    title: '휴대폰 접속',
    detail: '이 Mac과 같은 Wi-Fi에서 Safari 또는 Chrome 일반 탭으로 앱을 연다.',
  },
  {
    id: 'photo',
    title: '사진 선택·미리보기',
    detail:
      '사진 고르기에서 JPG, PNG 또는 WebP 사진을 고른 뒤 내 사진이 미리보기에 보이는지 확인한다.',
  },
  {
    id: 'review',
    title: '사진 반영',
    detail:
      '사진으로 이어가기를 눌러 선택한 사진이 간직한 장면에 보이는지 확인한다. 뜻을 적거나 질문을 건너뛸 수 있다.',
  },
  {
    id: 'save',
    title: '보드 저장',
    detail: '내 보드 저장을 누르고 나의 추구미 보드에서 사진과 저장 버전을 확인한다.',
  },
  {
    id: 'reopen',
    title: '탭을 닫은 뒤 재열람',
    detail:
      '앱 탭을 닫고 같은 브라우저에서 앱을 다시 연다. 같은 사진과 버전이 복구되는지 확인한다.',
  },
] as const
type Step = (typeof deviceSteps)[number]['id']
type Mark = 'pass' | 'fail' | 'untested'
type RecordBody = { device: string; note: string; checks: Record<Step, Mark>; revision: string }
function reject(statusCode: number, message: string): never {
  throw Object.assign(Error(message), { statusCode })
}

export function deviceTests(
  app: FastifyInstance,
  db: DatabaseSync,
  phone?: ReturnType<typeof phoneAccess>,
) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS device_reports (id TEXT PRIMARY KEY, observed TEXT NOT NULL, data TEXT NOT NULL)',
  )
  const build = currentRevision(process.cwd())
    .then((r) => r.head)
    .catch(() => null)
  app.get('/v1/device-tests', async (req) => {
    const host = req.hostname
    const local =
      (host === 'localhost' || host === '127.0.0.1') &&
      req.raw.socket.localAddress !== phone?.address
    const rows = db.prepare('SELECT * FROM device_reports ORDER BY rowid DESC').all()
    return {
      revision: await build,
      steps: deviceSteps,
      phone_url: local ? phone?.url : undefined,
      phone_qr: local ? phone?.qr : undefined,
      reports: rows.map((row) => {
        const data: RecordBody = JSON.parse(String(row.data)),
          marks = Object.values(data.checks)
        const outcome = marks.includes('fail')
          ? 'fail'
          : marks.every((m) => m === 'pass')
            ? 'pass'
            : 'partial'
        return { id: row.id, observed: row.observed, ...data, outcome }
      }),
    }
  })
  app.post('/v1/device-tests', { bodyLimit: 8192 }, async (req, reply) => {
    const b = req.body as (Partial<RecordBody> & { id?: string; physical?: boolean }) | null
    if (!b || typeof b.id !== 'string' || !/^[a-f0-9]{32}$/.test(b.id))
      reject(400, '기록 식별자를 확인해 주세요.')
    if (
      b.physical !== true ||
      typeof b.device !== 'string' ||
      !b.device.trim() ||
      b.device.length > 100
    )
      reject(400, '직접 확인한 휴대폰과 브라우저를 적어 주세요.')
    if (typeof b.note !== 'string' || b.note.length > 800)
      reject(400, '메모는 800자까지 기록할 수 있어요.')
    if (
      !b.checks ||
      typeof b.checks !== 'object' ||
      Array.isArray(b.checks) ||
      Object.keys(b.checks).length !== deviceSteps.length ||
      !deviceSteps.every((s) => ['pass', 'fail', 'untested'].includes(b.checks![s.id])) ||
      deviceSteps.every((s) => b.checks![s.id] === 'untested')
    )
      reject(400, '실제로 확인한 단계를 표시해 주세요.')
    if (!b.revision || b.revision !== (await build))
      reject(409, '실행 버전이 바뀌었어요. 새로 연 뒤 해당 버전의 결과를 기록해 주세요.')
    const checks = Object.fromEntries(deviceSteps.map((s) => [s.id, b.checks![s.id]]))
    const data = JSON.stringify({
      revision: b.revision,
      device: b.device.trim(),
      checks,
      note: b.note.trim(),
    })
    const prior = db.prepare('SELECT data FROM device_reports WHERE id=?').get(b.id)
    if (prior) {
      if (prior.data !== data) reject(409, '이미 저장한 기록이에요. 새 테스트로 입력해 주세요.')
      return { id: b.id }
    }
    db.prepare('INSERT INTO device_reports VALUES(?,?,?)').run(b.id, new Date().toISOString(), data)
    return reply.code(201).send({ id: b.id })
  })
}
