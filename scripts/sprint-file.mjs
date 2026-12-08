import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile, unlink } from 'node:fs/promises'
import { dirname, resolve, join } from 'node:path'
import { currentRevision, sprintSnapshot, stateScript } from '../src/sprints.ts'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const root = git('rev-parse', '--show-toplevel')
if (process.argv.includes('--install')) {
  // A configured hooks directory can be shared by other repositories.
  const config = spawnSync('git', ['config', '--get', 'core.hooksPath'], { encoding: 'utf8' })
  if (config.status === 0)
    throw Error(
      '기존 hooksPath를 사용 중입니다. 기존 post-commit에서 npm run sprint:file을 호출할 수 있습니다.',
    )
  if (config.status !== 1) throw Error('Git 훅 경로를 확인하지 못했습니다.')
  const path = resolve(root, git('rev-parse', '--git-path', 'hooks/post-commit'))
  const hook =
    '#!/bin/sh\n# BECOMING sprint checklist\nif test -f scripts/sprint-file.mjs; then node scripts/sprint-file.mjs; fi\n'
  await mkdir(dirname(path), { recursive: true })
  try {
    await writeFile(path, hook, { flag: 'wx', mode: 0o755 })
  } catch (err) {
    if (err.code !== 'EEXIST' || (await readFile(path, 'utf8')) !== hook) throw err
  }
}
if (!process.argv.includes('--install-only')) {
  const target = join(root, 'public/sprint-state.js')
  for (;;) {
    const revision = await currentRevision(root)
    const snapshot = await sprintSnapshot(root, revision)
    const temporary = target + '.' + randomUUID() + '.tmp'
    await writeFile(temporary, stateScript(snapshot), { flag: 'wx' })
    try {
      await rename(temporary, target)
    } finally {
      await unlink(temporary).catch((err) => {
        if (err.code !== 'ENOENT') throw err
      })
    }
    // If another commit finished during the write, reconcile to that HEAD.
    const latest = await currentRevision(root)
    if (latest.head === revision.head && latest.branch === revision.branch) break
  }
}
