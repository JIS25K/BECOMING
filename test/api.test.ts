import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { createApp } from '../src/api.ts'
import type { readPhoto } from '../src/semantic.ts'

const origin = 'http://localhost'
async function fixture(t: any, vision?: typeof readPhoto) {
  const folder = await mkdtemp(join(tmpdir(), 'becoming-api-'))
  let app = createApp({ folder, vision, visionAvailable: !!vision, origin })
  t.after(async () => {
    await app.close()
    await rm(folder, { recursive: true, force: true })
  })
  const makeUser = async () => {
    const cookie = (await app.inject('/v1/me/current')).headers['set-cookie']!.toString().split(
      ';',
    )[0]
    const send = async (
      method: any,
      url: string,
      payload?: any,
      headers: Record<string, string> = {},
    ) => app.inject({ method, url: '/v1' + url, headers: { origin, cookie, ...headers }, payload })
    const { profile } = (await send('POST', '/discovery-sessions')).json()
    let base = 0
    const modify = async (
      method: any,
      url: string,
      payload: any,
      headers: Record<string, string> = {},
    ) => {
      const res = await send(method, url, payload, {
        'x-base-version': String(base),
        'idempotency-key': randomUUID(),
        ...headers,
      })
      if (res.statusCode < 300 && res.json().version !== undefined) base = res.json().version
      return res
    }
    const path = '/profiles/' + profile.id,
      assets = '/discovery-sessions/' + profile.session_id + '/assets'
    const analyze = async (objective = 'discover') => {
      const res = await modify('POST', path + '/analysis', { objective })
      assert.equal(res.statusCode, 202)
      const job = '/jobs/' + res.json().job_id
      for (let i = 0; i < 100; i++) {
        const result = (await send('GET', job)).json()
        if (result.status !== 'running') return result
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      throw Error('analysis timed out')
    }
    return { send, modify, path, assets, analyze }
  }
  return {
    makeUser,
    restart: async () => {
      await app.close()
      app = createApp({ folder, origin })
    },
  }
}
const sample = () => readFile('public/references/light.webp')
test('statement-only save, idempotence, stale writes, owner isolation and restart', async (t) => {
  const f = await fixture(t),
    a = await f.makeUser(),
    b = await f.makeUser()
  assert.equal((await a.analyze()).result.assessment.state, 'insufficient')
  const payload = {
    kind: 'statement',
    source: 'writing',
    source_event_id: 'original',
    text: '차분하게 입고 싶어요.',
  }
  const head = { 'idempotency-key': 'submit', 'x-base-version': '0' }
  const first = await a.modify('POST', a.path + '/evidence', payload, head)
  assert.equal(first.statusCode, 201)
  assert.deepEqual(
    (await a.modify('POST', a.path + '/evidence', payload, head)).json(),
    first.json(),
  )
  assert.equal(
    (await a.modify('POST', a.path + '/evidence', payload)).json().event_id,
    first.json().event_id,
  )
  assert.equal(
    (await a.modify('POST', a.path + '/versions', {}, { 'x-base-version': '0' })).statusCode,
    409,
  )
  assert.equal((await a.analyze('self_goal')).result.assessment.state, 'sufficient')
  assert.equal((await a.modify('POST', a.path + '/versions', {})).statusCode, 201)
  assert.equal((await b.send('GET', a.path)).statusCode, 404)
  assert.equal(
    (await a.send('POST', a.path + '/analysis', {}, { origin: 'https://elsewhere.example' }))
      .statusCode,
    403,
  )
  await f.restart()
  assert.equal((await a.send('GET', '/me/current')).json().board.events[0].text, payload.text)
})
test('photo normalization, cache, answer, rejection, and withdrawal scrub board history', async (t) => {
  let calls = 0
  const f = await fixture(t, async (ref) => {
    calls++
    return { ref, detail: '왼쪽의 곡선', impression: '고요한 흐름', uncertainty: '조명의 영향' }
  })
  const a = await f.makeUser(),
    b = await f.makeUser()
  const bytes = await sharp(await sample())
    .withMetadata({ orientation: 1 })
    .jpeg()
    .toBuffer()
  const headers = { 'content-type': 'image/jpeg', 'x-vision-consent': 'yes' }
  assert.equal((await a.modify('POST', a.assets, Buffer.from('bad'), headers)).statusCode, 422)
  const uploaded = await a.modify('POST', a.assets, bytes, headers)
  const { asset_id, event_id } = uploaded.json()
  const path = a.assets + '/' + asset_id,
    photo = await a.send('GET', path)
  assert.equal(photo.statusCode, 200)
  assert.equal((await sharp(photo.rawPayload).metadata()).exif, undefined)
  assert.equal((await b.send('GET', path)).statusCode, 404)
  assert.equal((await a.modify('POST', a.assets, bytes, headers)).json().asset_id, asset_id)
  const j = await a.analyze()
  assert.equal(j.result.next.kind, 'ask')
  assert.equal(j.result.readings[0].ref, event_id)
  await a.analyze()
  assert.equal(calls, 1)
  await a.modify('POST', a.path + '/answers', { question_id: j.id, skip: true })
  assert.equal((await a.analyze()).result.next.kind, 'wait')
  await a.modify('POST', a.path + '/evidence', {
    kind: 'feedback',
    source: 'board',
    parents: [event_id],
    rejects: event_id,
  })
  assert.deepEqual((await a.analyze()).result.readings, [])
  await a.modify('POST', a.path + '/evidence', {
    kind: 'statement',
    source: 'board',
    text: '잔잔한 공간을 원해요',
  })
  await a.modify('POST', a.path + '/versions', {})
  await a.modify('DELETE', path, {})
  assert.equal((await a.send('GET', path)).statusCode, 404)
  const board = (await a.send('GET', a.path)).json().board
  assert.ok(!JSON.stringify(board).includes(event_id))
  assert.equal(board.result.assessment.state, 'sufficient')
})
test('unsigned external transfer is skipped and stale model completion cannot revive a deleted photo', async (t) => {
  let release!: () => void,
    started!: () => void,
    calls = 0
  const startedPromise = new Promise<void>((r) => {
    started = r
  })
  const gate = new Promise<void>((r) => {
    release = r
  })
  const f = await fixture(t, async (ref) => {
    calls++
    started()
    await gate
    return { ref, detail: '단서', impression: '인상', uncertainty: '' }
  })
  const a = await f.makeUser(),
    bytes = await sample()
  const local = await a.modify('POST', a.assets, bytes, { 'content-type': 'image/webp' })
  await a.analyze()
  assert.equal(calls, 0)
  const b = await f.makeUser()
  const remote = await b.modify('POST', b.assets, bytes, {
    'content-type': 'image/webp',
    'x-vision-consent': 'yes',
  })
  const job = await b.modify('POST', b.path + '/analysis', {})
  await startedPromise
  await b.modify('DELETE', b.assets + '/' + remote.json().asset_id, {})
  release()
  await new Promise((r) => setImmediate(r))
  assert.equal((await b.send('GET', '/jobs/' + job.json().job_id)).statusCode, 404)
  assert.equal((await b.send('GET', b.path)).json().profile.events.length, 0)
  assert.equal((await a.send('GET', a.assets + '/' + local.json().asset_id)).statusCode, 200)
})
test('invalid request references fail and invalid model provenance stays unconfirmed', async (t) => {
  const f = await fixture(t, async () => ({
    ref: 'other',
    detail: '단서',
    impression: '인상',
    uncertainty: '',
  }))
  const a = await f.makeUser()
  assert.equal(
    (await a.modify('POST', a.path + '/analysis', { evidence_ids: ['unknown'] })).statusCode,
    400,
  )
  await a.modify('POST', a.assets, await sample(), {
    'content-type': 'image/webp',
    'x-vision-consent': 'yes',
  })
  const j = await a.analyze()
  assert.deepEqual(j.result.readings, [])
  assert.equal(j.warnings.length, 1)
  assert.equal(j.result.assessment.state, 'partial')
  await a.modify('POST', a.path + '/versions', {})
  const deleted = await a.modify('DELETE', a.path, {})
  assert.equal((await a.send('GET', '/jobs/' + deleted.json().job_id)).json().status, 'done')
  assert.equal((await a.send('GET', '/me/current')).json().profile, null)
})
