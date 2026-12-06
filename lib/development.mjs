import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  writeFile,
  link,
  unlink,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  baselineCommit,
  developmentSteps,
  gates,
  releaseNote,
  repo,
  statuses,
  tasks,
} from './roadmap.mjs';

const exec = promisify(execFile);
const items = [...tasks, ...gates];
const keys = new Set(items.map((item) => item.id));
const reject = (message, status = 400) =>
  Object.assign(new Error(message), { status });

async function optionalFile(path) {
  try {
    return (await readFile(path, 'utf8')).trim();
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}
function webLink(input) {
  if (!input) return '';
  try {
    const url = new URL(input);
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {
    /* invalid URL */
  }
  throw reject('근거 링크는 http 또는 https 주소로 입력해 주세요.');
}
async function changes(directory) {
  let names;
  try {
    names = await readdir(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const files = names.filter((name) => /^[a-z0-9]+\.\d+\.json$/.test(name));
  const events = await Promise.all(
    files.map(async (name) =>
      JSON.parse(await readFile(join(directory, name), 'utf8')),
    ),
  );
  return events
    .filter((e) => keys.has(e.itemId))
    .sort((a, b) => b.at.localeCompare(a.at) || b.version - a.version);
}

export async function saveUpdate(directory, input) {
  const item = items.find((entry) => entry.id === input?.itemId);
  if (!item || !(item.options ?? statuses[item.group]).includes(input.status))
    throw reject('작업 항목과 상태를 확인해 주세요.');
  if (
    !Number.isSafeInteger(input.version) ||
    input.version < 0 ||
    input.version >= Number.MAX_SAFE_INTEGER
  )
    throw reject('기록 버전을 확인해 주세요.');
  if (
    typeof input.note !== 'string' ||
    !input.note.trim() ||
    input.note.length > 1000
  )
    throw reject('변경 근거를 1~1,000자로 입력해 주세요.');
  if (typeof input.url !== 'string' || input.url.length > 2048)
    throw reject('근거 링크를 확인해 주세요.');
  const { itemId, status } = input;
  const url = webLink(input.url.trim());
  await mkdir(directory, { recursive: true });
  const previous = input.version
    ? await optionalFile(join(directory, `${itemId}.${input.version}.json`))
    : '';
  if (input.version && !previous)
    throw reject('기록이 변경되었습니다. 목록을 다시 확인해 주세요.', 409);
  const event = {
    itemId,
    previous: previous ? JSON.parse(previous).status : item.status,
    status,
    note: input.note.trim(),
    url,
    at: new Date().toISOString(),
    version: input.version + 1,
  };
  const temp = join(directory, `${randomUUID()}.tmp`);
  // Publish the completed event once. A competing edit with the same revision must reload.
  await writeFile(temp, JSON.stringify(event), { flag: 'wx' });
  try {
    await link(temp, join(directory, `${itemId}.${event.version}.json`));
  } catch (error) {
    if (error.code === 'EEXIST')
      throw reject(
        '다른 창에서 이 항목을 수정했습니다. 최신 기록을 확인해 주세요.',
        409,
      );
    throw error;
  } finally {
    await unlink(temp);
  }
  return event;
}

async function recentCommits(root) {
  try {
    const { stdout } = await exec(
      'git',
      ['log', '-5', '--format=%H%x09%cI%x09%s'],
      { cwd: root, timeout: 3000 },
    );
    return stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [sha, at, ...subject] = line.split('\t');
        return { sha, at, title: subject.join(' ') };
      });
  } catch {
    return [];
  }
}
export async function developmentSnapshot(directory, projectRoot) {
  const [history, commits, source] = await Promise.all([
    changes(directory),
    recentCommits(projectRoot),
    optionalFile(join(directory, 'roadmap-link.txt')),
  ]);
  const records = items.map((item) => {
    const latest = history
      .filter((e) => e.itemId === item.id)
      .reduce(
        (best, e) => (!best || e.version > best.version ? e : best),
        null,
      );
    return {
      ...item,
      status: latest?.status ?? item.status,
      version: latest?.version ?? 0,
      latest,
    };
  });
  return {
    records,
    developmentSteps,
    releaseNote,
    statuses,
    history,
    commits,
    repo,
    baselineCommit,
    roadmapUrl: source ? webLink(source) : '',
  };
}
