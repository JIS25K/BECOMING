// Both stores commit together. Listing experiments never loads their photos.
function openArchive() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('becoming-experiments', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('index', { keyPath: 'id' });
      request.result.createObjectStore('runs', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction(stores, mode, work) {
  const db = await openArchive();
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
export function listExperiments() {
  return transaction(['index'], 'readonly', (tx, done) => {
    const request = tx.objectStore('index').getAll();
    request.onsuccess = () =>
      done(request.result.sort((a, b) => b.created - a.created));
  });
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
  };
  return transaction(stores, 'readwrite', (tx, done) => {
    tx.objectStore('runs').add({ id, schemaVersion: 1, photos, result });
    tx.objectStore('index').add(meta);
    done(meta);
  });
}
export function readExperiment(id) {
  return transaction(stores, 'readonly', (tx, done) => {
    const meta = tx.objectStore('index').get(id),
      run = tx.objectStore('runs').get(id);
    run.onsuccess = () =>
      done(
        run.result && meta.result ? { ...run.result, meta: meta.result } : null,
      );
  });
}
export function saveAnswers(meta, answers) {
  return transaction(['index'], 'readwrite', (tx, done, abort) => {
    const index = tx.objectStore('index'),
      request = index.get(meta.id);
    request.onsuccess = () => {
      if (request.result?.revision !== meta.revision)
        return abort(
          '다른 창에서 실험이 변경되었습니다. 새로고침해 최신 기록을 확인해 주세요.',
        );
      const updated = { ...meta, answers, revision: meta.revision + 1 };
      index.put(updated);
      done(updated);
    };
  });
}
export function deleteExperiment(id) {
  return transaction(stores, 'readwrite', (tx) => {
    for (const name of stores) tx.objectStore(name).delete(id);
  });
}
