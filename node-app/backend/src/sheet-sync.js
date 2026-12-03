import { one } from './db.js';

const REFRESH_MS = 60_000;
const MAX_EXPORT_BYTES = 10 * 1024 * 1024;

export async function downloadSheet(fetchSheet, url, contentType) {
  const response = await fetchSheet(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!response.ok || !response.body || !response.headers.get('content-type')?.includes(contentType)) {
    throw new Error('Ekspor Google Sheets tidak tersedia.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_EXPORT_BYTES) throw new Error('Ekspor Google Sheets melebihi 10 MB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export function createSheetSync({ key, label, load, save, now }) {
  let inflight;
  let lastAttempt = -Infinity;
  let state = { revision: '', checkedAt: 0 };
  return async db => {
    if (inflight) return inflight;
    const checkedAt = now();
    if (checkedAt - Math.max(lastAttempt, state.checkedAt) < REFRESH_MS) return state;
    lastAttempt = checkedAt;
    inflight = (async () => {
      try {
        const previous = await one(db, 'SELECT setting_value FROM fleetsync.app_settings WHERE setting_key=$1', [key]);
        if (previous) state = JSON.parse(previous.setting_value);
        if (checkedAt - state.checkedAt < REFRESH_MS) return state;
        const parsed = await load();
        state = await db.transaction(async tx => {
          await tx.query("INSERT INTO fleetsync.app_settings (setting_key, setting_value) VALUES ($1, '{}') ON CONFLICT DO NOTHING", [key]);
          const stored = await one(tx, 'SELECT setting_value FROM fleetsync.app_settings WHERE setting_key=$1 FOR UPDATE', [key]);
          const current = JSON.parse(stored.setting_value);
          if (current.checkedAt >= checkedAt) return current;
          if (current.revision !== parsed.revision) await save(tx, parsed);
          const next = { revision: parsed.revision, checkedAt };
          await tx.query('UPDATE fleetsync.app_settings SET setting_value=$2 WHERE setting_key=$1', [key, JSON.stringify(next)]);
          return next;
        });
      } catch (error) {
        console.warn('Sinkronisasi ' + label + ' gagal:', error.code || error.message);
      }
      return state;
    })();
    try { return await inflight; }
    finally { inflight = undefined; }
  };
}
