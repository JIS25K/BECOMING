// Both stores commit together. Listing experiments never loads their photos.
const discovery = 'becoming-experiments';
const semantic = 'becoming-semantic';

function openArchive(database) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('index', { keyPath: 'id' });
      request.result.createObjectStore('runs', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction(stores, mode, work, database = discovery) {
  const db = await openArchive(database);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result, reason;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(reason ?? tx.error ?? Error('저장을 완료하지 못했습니다.'));
      work(
        tx,
        (value) => {
          result = value;
        },
        (message) => {
          reason = Error(message);
          tx.abort();
        },
      );
    });
  } finally {
    db.close();
  }
}
const stores = ['index', 'runs'];
export function listExperiments(database = discovery) {
  return transaction(['index'], 'readonly', (tx, done) => {
    const request = tx.objectStore('index').getAll();
    request.onsuccess = () =>
      done(request.result.sort((a, b) => b.created - a.created));
  }, database);
}
export function saveExperiment(photos, result, answers) {
  const id = crypto.randomUUID();
  const meta = {
    id,
    created: Date.now(),
    title: result.direct.title,
    count: photos.length,
    answers,
    revision: 0,
    exposure: 'masked',
  };
  return transaction(stores, 'readwrite', (tx, done) => {
    tx.objectStore('runs').add({ id, schemaVersion: 1, photos, result });
    tx.objectStore('index').add(meta);
    done(meta);
  });
}
export function readExperiment(id, database = discovery) {
  return transaction(stores, 'readonly', (tx, done) => {
    const meta = tx.objectStore('index').get(id),
      run = tx.objectStore('runs').get(id);
    run.onsuccess = () =>
      done(
        run.result && meta.result ? { ...run.result, meta: meta.result } : null,
      );
  }, database);
}
function updateMeta(meta, patch, database = discovery) {
  return transaction(['index'], 'readwrite', (tx, done, abort) => {
    const index = tx.objectStore('index'),
      request = index.get(meta.id);
    request.onsuccess = () => {
      if (request.result?.revision !== meta.revision)
        return abort(
          '다른 창에서 실험이 변경되었습니다. 새로고침해 최신 기록을 확인해 주세요.',
        );
      const updated = {
        ...request.result,
        ...patch,
        revision: meta.revision + 1,
      };
      index.put(updated);
      done(updated);
    };
  }, database);
}
export const listSemanticRuns = () => listExperiments(semantic);
export const readSemanticRun = (id) => readExperiment(id, semantic);
export function saveSemanticChoices(photos, choices) {
  const id = crypto.randomUUID();
  const meta = { id, created: Date.now(), revision: 0 };
  const run = { id, photos, choices };
  return transaction(stores, 'readwrite', (tx, done) => {
    tx.objectStore('runs').add(run);
    tx.objectStore('index').add(meta);
    done({ ...run, meta });
  }, semantic);
}
export function saveSemanticResult(meta, result) {
  return updateMeta(meta, { result }, semantic);
}
export function saveAnswers(meta, answers) {
  return updateMeta(meta, { answers });
}
// The random UUID's last bit gives each experiment a stable randomized display order.
export function blindOrder(id) {
  return parseInt(id.slice(-1), 16) % 2
    ? ['structured', 'direct']
    : ['direct', 'structured'];
}
export function markRevealed(meta) {
  return updateMeta(meta, { exposure: 'revealed' });
}
export function saveEvaluation(meta, slot, rawReason) {
  const reason = rawReason.trim();
  if (
    meta.evaluation ||
    ![0, 1].includes(slot) ||
    !reason ||
    reason.length > 2000
  )
    throw Error('두 설명 중 하나를 선택하고 이유를 1~2,000자로 적어 주세요.');
  const order = blindOrder(meta.id);
  return updateMeta(meta, {
    evaluation: {
      slot,
      order,
      method: order[slot],
      reason,
      at: new Date().toISOString(),
      priorExposure: meta.exposure ?? 'unknown',
    },
  });
}
export function deleteExperiment(id) {
  return transaction(stores, 'readwrite', (tx) => {
    for (const name of stores) tx.objectStore(name).delete(id);
  });
}

export const personalArchive = 'becoming-personal-discovery';
export function writePersonalRun(run) {
  return transaction(
    stores,
    'readwrite',
    (tx, done, abort) => {
      const index = tx.objectStore('index'),
        previous = index.get(run.id);
      previous.onsuccess = () => {
        if ((previous.result?.revision ?? -1) !== run.revision)
          return abort(
            '다른 창에서 변경되거나 삭제된 회차입니다. 새로고침해 주세요.',
          );
        const revision = run.revision + 1;
        const record = { ...run, revision };
        delete record.meta;
        tx.objectStore('runs').put(record);
        index.put({
          id: run.id,
          created: run.created,
          title: run.context.scene,
          revision,
        });
        done(record);
      };
    },
    personalArchive,
  );
}
export function deletePersonalRun(id) {
  return transaction(
    stores,
    'readwrite',
    (tx) => {
      for (const name of stores) tx.objectStore(name).delete(id);
    },
    personalArchive,
  );
}
