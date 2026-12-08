import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createCipheriv, createDecipheriv, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareBoard } from './changes.ts'
import { discover, type Evidence, type Objective } from './discovery.ts'

export type Profile = { id: string; session_id: string; version: number; events: Evidence[] }
export type Board = {
  number: number
  comparison?: ReturnType<typeof compareBoard>
  saved_at: string
  events: Evidence[]
  result: ReturnType<typeof discover>
  objective: Objective
}
export function openStore(folder: string) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const keyFile = join(folder, 'photos.key')
  try {
    writeFileSync(keyFile, randomBytes(32), { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
  }
  const key = readFileSync(keyFile)
  const db = new DatabaseSync(join(folder, 'studio.sqlite'))
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, owner TEXT UNIQUE, session TEXT UNIQUE, doc TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, profile TEXT REFERENCES profiles ON DELETE CASCADE, digest TEXT, bytes BLOB, color TEXT, UNIQUE(profile,digest));
    CREATE TABLE IF NOT EXISTS boards(profile TEXT REFERENCES profiles ON DELETE CASCADE, number INTEGER, snapshot TEXT NOT NULL, PRIMARY KEY(profile,number));
    CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, profile TEXT REFERENCES profiles ON DELETE CASCADE, owner TEXT, revision INTEGER, status TEXT, doc TEXT);
    CREATE TABLE IF NOT EXISTS receipts(profile TEXT REFERENCES profiles ON DELETE CASCADE, key TEXT, signature TEXT, status INTEGER, body TEXT, PRIMARY KEY(profile,key));
    UPDATE jobs SET status='interrupted' WHERE status='running';
  `)
  const one = (sql: string, ...params: (string | number)[]) =>
    db.prepare(sql).get(...params) as Record<string, any> | undefined
  const run = (sql: string, ...params: (string | number | Buffer | null)[]) =>
    db.prepare(sql).run(...params)
  function transaction<T>(fn: () => T) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  function current(owner: string): Profile | null {
    const row = one('SELECT doc FROM profiles WHERE owner=?', owner)
    return row ? JSON.parse(row.doc) : null
  }
  function create(owner: string) {
    const p: Profile = { id: randomUUID(), session_id: randomUUID(), version: 0, events: [] }
    run('INSERT INTO profiles VALUES(?,?,?,?)', p.id, owner, p.session_id, JSON.stringify(p))
    return p
  }
  function persist(p: Profile) {
    p.version++
    run('UPDATE profiles SET doc=? WHERE id=?', JSON.stringify(p), p.id)
    run(
      "UPDATE jobs SET status='stale',doc='{}' WHERE profile=? AND status IN ('running','done')",
      p.id,
    )
  }
  function board(p: Profile, number?: number): Board | null {
    const row =
      number !== undefined
        ? one('SELECT snapshot FROM boards WHERE profile=? AND number=?', p.id, number)
        : one('SELECT snapshot FROM boards WHERE profile=? ORDER BY number DESC LIMIT 1', p.id)
    return row ? JSON.parse(row.snapshot) : null
  }
  function saveBoard(p: Profile, objective: Objective) {
    const previous = board(p)
    const saved: Board = {
      number: (previous?.number ?? 0) + 1,
      comparison: compareBoard(previous, p.events, objective),
      saved_at: new Date().toISOString(),
      events: p.events,
      result: discover(p.events, objective),
      objective,
    }
    run('INSERT INTO boards VALUES(?,?,?)', p.id, saved.number, JSON.stringify(saved))
    persist(p)
    return saved
  }
  function withdraw(p: Profile, id: string) {
    const ids = new Set([id])
    // Events are appended after their parents. Independent statements survive withdrawal.
    for (const e of p.events) if (e.parents?.some((x) => ids.has(x))) ids.add(e.id)
    const dropped = p.events.filter((e) => ids.has(e.id))
    function remaining(events: Evidence[]) {
      return events
        .filter((e) => !ids.has(e.id))
        .map((e) => {
          if (e.answer?.basis.some((id) => ids.has(id))) delete e.answer
          if (e.supersedes && ids.has(e.supersedes)) delete e.supersedes
          if (e.reading_after && ids.has(e.reading_after)) delete e.reading_after
          return e
        })
    }
    p.events = remaining(p.events)
    for (const e of dropped)
      if (e.asset_id) run('DELETE FROM assets WHERE profile=? AND id=?', p.id, e.asset_id)
    const rows = db
      .prepare('SELECT number,snapshot FROM boards WHERE profile=? ORDER BY number')
      .all(p.id)
    let previous: Board | null = null
    let previousAffected = false
    for (const row of rows) {
      const saved: Board = JSON.parse(String(row.snapshot))
      const affected = saved.events.some(
        (e) => ids.has(e.id) || e.answer?.basis.some((id) => ids.has(id)),
      )
      if (affected) {
        saved.events = remaining(saved.events)
        saved.result = discover(saved.events, saved.objective)
      }
      if ((affected || previousAffected) && saved.comparison)
        saved.comparison = compareBoard(previous, saved.events, saved.objective, saved.result)
      const dirty = affected || previousAffected
      previous = saved
      previousAffected = affected
      if (!dirty) continue
      run(
        'UPDATE boards SET snapshot=? WHERE profile=? AND number=?',
        JSON.stringify(saved),
        p.id,
        saved.number,
      )
    }
    run('DELETE FROM receipts WHERE profile=?', p.id)
    run('DELETE FROM jobs WHERE profile=?', p.id)
    persist(p)
  }
  function encrypt(bytes: Buffer) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', key, iv)
    const body = Buffer.concat([cipher.update(bytes), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), body])
  }
  function photo(profile: string, id: string): Buffer | null {
    const row = one('SELECT bytes FROM assets WHERE profile=? AND id=?', profile, id)
    if (!row) return null
    const blob = Buffer.from(row.bytes),
      cipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12))
    cipher.setAuthTag(blob.subarray(12, 28))
    return Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()])
  }
  return {
    db,
    one,
    run,
    transaction,
    current,
    create,
    persist,
    board,
    saveBoard,
    withdraw,
    encrypt,
    photo,
  }
}
