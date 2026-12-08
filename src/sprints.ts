import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const statuses = ['todo', 'doing', 'verify', 'done'] as const
type Status = (typeof statuses)[number]
type Item = { id: string; title: string; note: string; status: Status; commit?: string }
type Catalog = { since: string; sprints: { name: string; title: string; items: Item[] }[] }

async function git(repo: string, ...args: string[]) {
  return (
    await exec('git', ['--no-optional-locks', '-C', repo, ...args], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    })
  ).stdout
}

export async function currentRevision(repo: string) {
  const [head, branch] = await Promise.all([
    git(repo, 'rev-parse', '--verify', 'HEAD'),
    git(repo, 'branch', '--show-current'),
  ])
  return { head: head.trim(), branch: branch.trim() || '분리된 HEAD' }
}

export async function sprintSnapshot(
  repo: string,
  revision: Awaited<ReturnType<typeof currentRevision>>,
) {
  // Pin the catalog and history to the same immutable commit, including during a concurrent commit.
  const catalog: Catalog = JSON.parse(await git(repo, 'show', revision.head + ':docs/sprints.json'))
  if (!/^[a-f0-9]{40,64}$/.test(catalog.since)) throw Error('Invalid sprint baseline')
  const items = new Map(catalog.sprints.flatMap((s) => s.items).map((item) => [item.id, item]))
  const shallow = (await git(repo, 'rev-parse', '--is-shallow-repository')).trim() === 'true'
  let range = catalog.since + '..' + revision.head
  if (shallow) {
    try {
      await git(repo, 'cat-file', '-e', catalog.since + '^{commit}')
    } catch {
      range = revision.head
    }
  }
  const fields = (
    await git(
      repo,
      'log',
      '--topo-order',
      '--reverse',
      '-z',
      '--format=%H%x00%cI%x00%s%x00%(trailers:key=Sprint-Check,valueonly,separator=%0A)',
      range,
    )
  ).split('\0')
  const commits = []
  for (let i = 0; i + 3 < fields.length; i += 4) {
    const [sha, date, subject, trailers] = fields.slice(i, i + 4)
    const touched = new Set(
      [...items.values()].filter((item) => item.commit === sha).map((item) => item.id),
    )
    for (const line of trailers.split('\n')) {
      const match = /^([a-z0-9-]+)\s+(todo|doing|verify|done)(?:\s+\|\s+(.+))?$/.exec(line.trim())
      const item = match && items.get(match[1])
      if (!match || !item) continue
      item.status = match[2] as Status
      if (match[3]) item.note = match[3]
      item.commit = sha
      touched.add(item.id)
    }
    commits.push({ sha, date, subject, items: [...touched] })
  }
  return { ...revision, sprints: catalog.sprints, commits: commits.reverse().slice(0, 12) }
}

export function stateScript(snapshot: Awaited<ReturnType<typeof sprintSnapshot>>) {
  return 'window.showSprintState(' + JSON.stringify(snapshot).replace(/</g, '\\u003c') + ');\n'
}

export function sprintReader(repo: string) {
  let cached: { key: string; value: Promise<string> } | undefined
  return async () => {
    const revision = await currentRevision(repo)
    const key = revision.head + ':' + revision.branch
    if (cached?.key === key) return cached.value
    const value = sprintSnapshot(repo, revision).then(stateScript)
    cached = { key, value }
    try {
      return await value
    } catch (err) {
      if (cached?.value === value) cached = undefined
      throw err
    }
  }
}
