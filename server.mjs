import http from 'node:http';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { analyze, matchPhrases } from './lib/vision.mjs';
import { developmentSnapshot, saveUpdate } from './lib/development.mjs';

import { discoveryConfig, runDiscovery } from './lib/discovery.mjs';
if (
  await access('.env').then(
    () => true,
    () => false,
  )
)
  process.loadEnvFile('.env');

const root = new URL('./', import.meta.url);
const projectRoot = fileURLToPath(root);
const journal =
  process.env.DEVELOPMENT_JOURNAL_DIR ||
  fileURLToPath(new URL('.local/development/', root));
const binary = fileURLToPath(new URL('.local/runtime/ollama', root));
const bundled = await access(binary).then(
  () => true,
  () => false,
);
const model = process.env.OLLAMA_MODEL || 'qwen3-vl:2b-instruct';
const url = (
  process.env.OLLAMA_URL || `http://127.0.0.1:${bundled ? 11436 : 11434}`
).replace(/\/$/, '');
if (
  !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname) ||
  /-cloud(?::|$)|:cloud$/.test(model)
)
  throw new Error('이 버전은 로컬 Ollama 모델만 지원합니다.');
const port = Number(process.env.PORT || 4173);
const files = new Map(
  Object.entries({
    '/': 'index.html',
    '/lab': 'index.html',
    '/discovery': 'discovery.html',
    '/discovery.js': 'discovery.js',
    '/discovery.css': 'discovery.css',
    ...Object.fromEntries(
      [1, 2, 3, 4, 5, 6].map((n) => [
        `/examples/discovery/look-${n}.webp`,
        `examples/discovery/look-${n}.webp`,
      ]),
    ),
    '/semantic': 'semantic.html',
    '/semantic.js': 'semantic.js',
    '/semantic.css': 'semantic.css',
    '/semantic-phrases.js': 'semantic-phrases.js',
    '/dashboard': 'dashboard.html',
    '/dashboard.js': 'dashboard.js',
    '/dashboard.css': 'dashboard.css',
    '/lab.css': 'lab.css',
    '/app.js': 'app.js',
    '/profile.js': 'profile.js',
    '/photos.js': 'photos.js',
    '/experiments.js': 'experiments.js',
    ...Object.fromEntries(
      [1, 2, 3].map((n) => [
        `/examples/look-${n}.webp`,
        `examples/look-${n}.webp`,
      ]),
    ),
  }),
);
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  webp: 'image/webp',
};
let child;
let busy = false;
async function health() {
  try {
    const res = await fetch(`${url}/api/tags`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) throw Error();
    const { models } = await res.json();
    const installed = models.find(
      (m) => m.name === model || m.name === `${model}:latest`,
    );
    return {
      ready: Boolean(installed),
      modelDigest: installed?.digest,
      running: true,
      model,
    };
  } catch {
    return { ready: false, running: false, model };
  }
}
async function launchLocal() {
  if (!bundled || process.env.OLLAMA_URL || (await health()).running) return;
  child = spawn(binary, ['serve'], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR,
      OLLAMA_HOST: '127.0.0.1:11436',
      OLLAMA_MODELS: fileURLToPath(new URL('.local/models', root)),
      OLLAMA_NO_CLOUD: '1',
    },
    stdio: 'ignore',
  });
  child.on('error', () =>
    console.error('프로젝트용 Ollama를 시작할 수 없습니다.'),
  );
  for (let i = 0; i < 30 && !(await health()).running; i++) await delay(150);
}

let startingLocal;
async function ensureLocal() {
  startingLocal ??= launchLocal().finally(() => {
    startingLocal = undefined;
  });
  await startingLocal;
  return health();
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}
function badInput(message, status = 400) {
  return Object.assign(new Error(message), { status });
}
async function readJson(req, limit, tooLarge) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw badInput(tooLarge, 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw badInput('요청 데이터를 읽지 못했습니다.');
  }
}
const jpeg = (value) =>
  typeof value === 'string' &&
  value.length < 2_500_000 &&
  value.startsWith('/9j/') &&
  /^[A-Za-z0-9+/]+={0,2}$/.test(value);

async function references(req) {
  const input = await readJson(
    req,
    12 * 1024 * 1024,
    '사진 용량이 큽니다. 사진 수를 줄여 주세요.',
  );
  if (
    !Array.isArray(input?.images) ||
    input.images.length < 2 ||
    input.images.length > 20 ||
    !input.images.every(jpeg) ||
    !jpeg(input.sheet)
  )
    throw badInput('JPEG로 변환된 사진 2~20장이 필요합니다.');
  return input;
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  );
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host))
    return json(res, 403, { error: '로컬 주소를 사용해 주세요.' });
  const path = (req.url || '/').split('?')[0];
  try {
    if (req.method === 'GET' && path === '/' && !new URL(req.url,'http://localhost').searchParams.has('experiment')) {
      res.writeHead(302, {Location:'/discovery'});
      return res.end();
    }
    if (req.method === 'GET' && files.has(path)) {
      const name = files.get(path);
      const bytes = await readFile(new URL(`public/${name}`, root));
      res.writeHead(200, { 'Content-Type': types[name.split('.').pop()] });
      return res.end(bytes);
    }
    if (req.method === 'GET' && path === '/api/discovery')
      return json(res, 200, discoveryConfig(process.env, model));
    if (req.method === 'GET' && path === '/api/status')
      return json(res, 200, await ensureLocal());
    if (req.method === 'GET' && path === '/api/development')
      return json(res, 200, await developmentSnapshot(journal, projectRoot));
    if (
      req.method !== 'POST' ||
      ![
        '/api/discovery',
        '/api/analyze',
        '/api/semantic',
        '/api/development/updates',
      ].includes(path)
    )
      return json(res, 404, { error: '찾을 수 없습니다.' });
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}`)
      return json(res, 403, {
        error: '다른 사이트의 요청은 허용되지 않습니다.',
      });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json')
      return json(res, 415, { error: 'JSON 형식이 필요합니다.' });
    if (path === '/api/development/updates') {
      const input = await readJson(req, 16384, '기록이 너무 깁니다.');
      return json(res, 201, await saveUpdate(journal, input));
    }
    if (busy)
      return json(res, 409, {
        error: '다른 분석이 진행 중입니다. 잠시 후 다시 시도해 주세요.',
      });
    busy = true;
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    try {
      if (path === '/api/discovery') {
        if (origin !== `http://${req.headers.host}`)
          throw badInput('로컬 화면에서 시작해 주세요.', 403);
        const input = await readJson(
          req,
          4_100_000,
          '사진 보드가 너무 큽니다.',
        );
        if (input?.provider === 'local' && !(await ensureLocal()).ready)
          throw badInput(
            '이 기기에서 선택한 Ollama 모델을 사용할 수 없습니다.',
            503,
          );
        return json(
          res,
          200,
          await runDiscovery(input, {
            localModel: model,
            localUrl: url,
            signal: abort.signal,
          }),
        );
      }
      const semantic = path === '/api/semantic';
      const input = semantic
        ? await readJson(req, 2_510_000, '사진 보드의 용량이 너무 큽니다.')
        : await references(req);
      if (semantic && !jpeg(input?.sheet))
        throw badInput('JPEG 사진 보드가 필요합니다.');
      const modelState = await ensureLocal();
      if (!modelState.ready)
        throw badInput(`로컬 모델을 준비해 주세요. ollama pull ${model}`, 503);
      const options = {
        url,
        model,
        modelDigest: modelState.modelDigest,
        signal: abort.signal,
      };
      if (semantic)
        return json(res, 200, await matchPhrases(options, input.sheet));
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
      });
      const emit = (event) => {
        if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`);
      };
      try {
        await analyze(options, input, emit);
      } catch (error) {
        emit({
          type: 'error',
          text:
            error.name === 'TimeoutError'
              ? '모델 응답 시간이 초과되었습니다. 사진 수를 줄여 다시 시도해 주세요.'
              : error.message,
        });
      }
      res.end();
    } finally {
      busy = false;
    }
  } catch (error) {
    if (!res.destroyed && !res.headersSent)
      json(res, error.status || 500, {
        error: error.status
          ? error.message
          : '요청을 처리할 수 없습니다. 다시 시도해 주세요.',
      });
  }
});
server.listen(port, '127.0.0.1', () =>
  console.log(`Aesthetic Lab  http://127.0.0.1:${port}`),
);
process.on('exit', () => child?.kill());
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => process.exit(0));
