import { createHash } from 'node:crypto';
import { audit } from './db.js';
import { OCC_SHEET_SOURCE, OCC_SOURCE_ID, parseOccChecks } from './occ.js';
import { createSheetSync, downloadSheet } from './sheet-sync.js';
import { readSpreadsheetTables } from './spreadsheet.js';

const SHEET = 'Inventory Availability';
const SOURCE = 'Google Sheets Inventory Availability';
const EXPORT_URL = 'https://docs.google.com/spreadsheets/d/' + OCC_SOURCE_ID + '/export?format=csv&gid=836476251';

export function readLiveInventorySheet(bytes) {
  const { rows } = readSpreadsheetTables(bytes, 'csv', { maxRows: 10_000 });
  const checks = parseOccChecks(SHEET, rows);
  if (!checks.length) throw new Error('Sheet Inventory Availability belum memiliki tanggal pemeriksaan.');
  const revision = createHash('sha256').update(JSON.stringify(checks)).digest('hex');
  return { checks, revision };
}

async function saveInventoryChecks(tx, { checks, revision }) {
  // Before live sync, a version above 1 on an imported row meant a website edit.
  const saved = await tx.query(`
    INSERT INTO fleetsync.occ_checks AS existing (kind, work_date, statuses, notes, source_row, source)
    SELECT 'availability', work_date, statuses, notes, source_row, $2
    FROM jsonb_to_recordset($1::jsonb) AS sheet(work_date date, statuses jsonb, notes text, source_row integer)
    ON CONFLICT (kind, work_date) DO UPDATE SET
      statuses = excluded.statuses, notes = excluded.notes, source_row = excluded.source_row,
      source = excluded.source, version = existing.version + 1, updated_at = now()
    WHERE (existing.source = $2 OR (existing.source = $3 AND existing.version = 1))
      AND (existing.statuses, existing.notes, existing.source_row)
        IS DISTINCT FROM (excluded.statuses, excluded.notes, excluded.source_row)
    RETURNING work_date
  `, [JSON.stringify(checks), SOURCE, OCC_SHEET_SOURCE]);
  if (saved.rows.length) {
    await audit(tx, null, 'sync', 'occ-source', revision, {
      source: OCC_SOURCE_ID, sheet: SHEET, checks: saved.rows.length,
    });
  }
}

export function createInventorySheetSync({ fetchSheet = fetch, now = Date.now } = {}) {
  return createSheetSync({
    key: 'occ_inventory_sheet_sync',
    label: SHEET,
    now,
    load: async () => readLiveInventorySheet(await downloadSheet(fetchSheet, EXPORT_URL, 'text/csv')),
    save: saveInventoryChecks,
  });
}
