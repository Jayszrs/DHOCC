import { CCTV_SITES, CCTV_SOURCE_ID, cctvSourceDate, parseCctvSource } from './cctv.js';
import { audit, one } from './db.js';
import { readSpreadsheetTables } from './spreadsheet.js';

const SHEET = 'Sheet1';
const SETTINGS_KEY = 'cctv_sheet_sync';
const EXPORT_URL = 'https://docs.google.com/spreadsheets/d/' + CCTV_SOURCE_ID + '/export?format=xlsx';
const REFRESH_MS = 60_000;
const MAX_EXPORT_BYTES = 10 * 1024 * 1024;

function sheetDate(value, date1904) {
  if (!/^\d{1,5}(?:\.0+)?$/.test(value)) return cctvSourceDate(value);
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return new Date(epoch + Number(value) * 86_400_000).toISOString().slice(0, 10);
}

export function readLiveCctvSheet(bytes, options) {
  const book = readSpreadsheetTables(bytes, 'xlsx', { sheetName: SHEET, maxRows: 10_000 });
  const rows = book.rows.map(row => Array.from(row, value => String(value ?? '')));
  const header = rows[0]?.map(value => value.trim());
  const columns = rows[1]?.map(value => value.trim().toLowerCase());
  const siteColumns = CCTV_SITES.map(site => header?.indexOf(site) ?? -1);
  const labels = ['total', 'cctv down', 'cctv on', 'availability', 'remarks'];
  if (columns?.[0] !== 'date' || siteColumns.some(col => col < 1 || labels.some((label, i) => columns[col + i] !== label))) {
    throw new Error('Header Sheet1 CCTV berubah.');
  }
  const values = [header, columns];
  const raw_values = [header, columns];
  const percent = new Intl.NumberFormat('id-ID', { style: 'percent' });
  for (const row of rows.slice(2)) {
    const day = sheetDate(row[0]?.trim() || '', book.date1904);
    const raw = [day];
    const formatted = [day];
    for (const col of siteColumns) {
      const [total, down, on, availability, remarks] = Array.from({ length: 5 }, (_, i) => row[col + i] ?? '');
      const number = value => value.trim() === '' ? '' : Number(value);
      const metrics = [total, down, on, availability].map(number);
      if (!day && [total, down, on, availability, remarks].some(value => value.trim())) {
        throw new Error('Tanggal sumber CCTV tidak valid di baris ' + (values.length + 1));
      }
      if (metrics[0] !== '' && metrics[0] !== 0
          && (metrics[0] > 10_000 || !Number.isInteger(metrics[0]) || metrics[0] < 0
            || metrics[2] === '' || metrics[3] === '')) {
        throw new Error('Angka sumber CCTV belum lengkap di baris ' + (values.length + 1));
      }
      for (const [i, value] of [...metrics, remarks].entries()) raw[col + i] = value;
      formatted[col + 3] = Number.isFinite(metrics[3]) ? percent.format(metrics[3]) : '';
      formatted[col + 4] = remarks.trim() ? remarks : '';
    }
    raw_values.push(raw);
    values.push(formatted);
  }
  const parsed = parseCctvSource({ spreadsheetId: CCTV_SOURCE_ID, values, raw_values }, options);
  if (!parsed.rows.length) throw new Error('Sheet1 CCTV belum memiliki laporan yang bisa disinkronkan.');
  return parsed;
}

async function downloadSheet(fetchSheet) {
  const response = await fetchSheet(EXPORT_URL, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) {
    throw new Error('Ekspor Google Sheets tidak tersedia.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_EXPORT_BYTES) throw new Error('Ekspor CCTV melebihi 10 MB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function syncReports(tx, parsed) {
  const records = JSON.stringify(parsed.rows);
  const saved = await tx.query(`
    INSERT INTO fleetsync.cctv_daily AS existing
      (site, work_date, total_count, down_count, online_count, availability_percent, remarks, incidents, source_snapshot, source_flags, source)
    SELECT site, work_date, total_count, down_count, online_count, availability_percent, remarks, incidents, source_snapshot, source_flags, 'sheet'
    FROM jsonb_to_recordset($1::jsonb) AS sheet(site text, work_date date, total_count integer, down_count integer,
      online_count integer, availability_percent numeric(14,10), remarks text, incidents jsonb, source_snapshot jsonb, source_flags jsonb)
    ON CONFLICT (site, work_date) DO UPDATE SET
      total_count = excluded.total_count, down_count = excluded.down_count, online_count = excluded.online_count,
      availability_percent = excluded.availability_percent, remarks = excluded.remarks, incidents = excluded.incidents,
      source_snapshot = excluded.source_snapshot, source_flags = excluded.source_flags,
      version = existing.version + 1, updated_at = now()
    WHERE existing.source = 'sheet' AND existing.source_snapshot->>'spreadsheet_id' = $2
      AND existing.source_snapshot->>'sheet' = $3
      AND (existing.total_count, existing.down_count, existing.online_count, existing.availability_percent, existing.remarks,
        existing.incidents, existing.source_snapshot, existing.source_flags)
      IS DISTINCT FROM (excluded.total_count, excluded.down_count, excluded.online_count, excluded.availability_percent,
        excluded.remarks, excluded.incidents, excluded.source_snapshot, excluded.source_flags)
    RETURNING site
  `, [records, CCTV_SOURCE_ID, SHEET]);
  const removed = await tx.query(`
    UPDATE fleetsync.cctv_daily AS existing
    SET source_snapshot = source_snapshot || jsonb_build_object('removed_at', now()),
      version = version + 1, updated_at = now()
    WHERE source = 'sheet' AND source_snapshot->>'spreadsheet_id' = $2 AND source_snapshot->>'sheet' = $3
      AND NOT (source_snapshot ? 'removed_at') AND work_date BETWEEN $4 AND $5
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset($1::jsonb) AS sheet(site text, work_date date)
        WHERE sheet.site = existing.site AND sheet.work_date = existing.work_date
      )
    RETURNING site
  `, [records, CCTV_SOURCE_ID, SHEET, parsed.from, parsed.to]);
  if (saved.rows.length || removed.rows.length) {
    await audit(tx, null, 'sync', 'cctv-source', parsed.revision, {
      source: CCTV_SOURCE_ID, saved: saved.rows.length, removed: removed.rows.length,
    });
  }
}

async function saveRevision(db, parsed, checkedAt) {
  return db.transaction(async tx => {
    await tx.query("INSERT INTO fleetsync.app_settings (setting_key, setting_value) VALUES ($1, '{}') ON CONFLICT DO NOTHING", [SETTINGS_KEY]);
    const state = JSON.parse((await one(tx, 'SELECT setting_value FROM fleetsync.app_settings WHERE setting_key=$1 FOR UPDATE', [SETTINGS_KEY])).setting_value);
    if (state.checkedAt >= checkedAt) return state;
    if (state.revision !== parsed.revision) await syncReports(tx, parsed);
    const next = { revision: parsed.revision, checkedAt };
    await tx.query('UPDATE fleetsync.app_settings SET setting_value=$2 WHERE setting_key=$1', [SETTINGS_KEY, JSON.stringify(next)]);
    return next;
  });
}

export function createCctvSheetSync({ fetchSheet = fetch, now = Date.now } = {}) {
  let inflight;
  let lastAttempt;
  let state = { revision: '', checkedAt: 0 };
  return async db => {
    if (inflight) return inflight;
    const checkedAt = now();
    if (checkedAt - Math.max(lastAttempt ?? -Infinity, state.checkedAt) < REFRESH_MS) return state;
    lastAttempt = checkedAt;
    inflight = (async () => {
      try {
        const previous = await one(db, 'SELECT setting_value FROM fleetsync.app_settings WHERE setting_key=$1', [SETTINGS_KEY]);
        if (previous) state = JSON.parse(previous.setting_value);
        if (checkedAt - state.checkedAt < REFRESH_MS) return state;
        const parsed = readLiveCctvSheet(await downloadSheet(fetchSheet));
        state = await saveRevision(db, parsed, checkedAt);
      } catch (error) {
        console.warn('Sinkronisasi CCTV gagal:', error.code || error.message);
      }
      return state;
    })();
    try { return await inflight; }
    finally { inflight = undefined; }
  };
}
