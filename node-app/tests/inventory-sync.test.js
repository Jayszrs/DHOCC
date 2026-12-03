import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../backend/src/app.js';
import { database, initialize } from '../backend/src/db.js';
import { createInventorySheetSync } from '../backend/src/inventory-sync.js';
import { OCC_ITEMS, OCC_SHEET_SOURCE, OccRepository } from '../backend/src/occ.js';
import { readSpreadsheetTables } from '../backend/src/spreadsheet.js';

const day = '2026-12-03';
const previousDay = '2026-12-02';
const nextDay = '2026-12-04';

function sheet({ firstStatus = 'OK', addDate = false } = {}) {
  const rows = [
    ['Judul'], [], [], [],
    ['No.', 'Date', 'Day', ...OCC_ITEMS, 'Issue Count', 'Overall', 'Notes'],
    [1, '02-Des-2026', 'Wednesday', ...OCC_ITEMS.map(() => 'OK')],
    [2, '03-Des-2026', 'Thursday', firstStatus, ...OCC_ITEMS.slice(1).map(() => 'OK'), 0, 'OK', 'Cek, selesai'],
    ...(addDate ? [[3, '04-Des-2026', 'Friday', ...OCC_ITEMS.map(() => 'Not Checked')]] : []),
    ['ASSET & PHOTO REFERENCE'],
    [1, 'T.MIC.01', '', 'Mic Stand / Table Mic'],
  ];
  return rows.map(row => row.map(value => '"' + value + '"').join(',')).join('\n');
}

test('Inventory Availability sync replaces stale imports and publishes new dates to guests and exports', async () => {
  const db = await database({ url: '', dataDir: null });
  try {
    await initialize(db);
    await db.query(`
      INSERT INTO fleetsync.occ_checks (kind, work_date, notes, source, version)
      VALUES ('availability', $1, '', $3, 1), ('availability', $2, 'Existing website edit', $3, 2)
    `, [day, previousDay, OCC_SHEET_SOURCE]);
    let now = Date.now();
    let body = sheet();
    let downloads = 0;
    const syncInventory = createInventorySheetSync({
      now: () => now,
      fetchSheet: async url => {
        assert.equal(new URL(url).searchParams.get('gid'), '836476251');
        downloads++;
        return new Response(body, { headers: { 'content-type': 'text/csv' } });
      },
    });
    const viewer = request(createApp({ db, syncInventory }));
    const repo = new OccRepository(db);
    const page = await viewer.get('/occ-availability').query({ work_date: day });
    assert.equal(page.status, 200);
    const initial = page.text.match(/data-inventory-sync-revision="([a-f0-9]{64})"/)?.[1];
    assert.ok(initial);
    assert.equal((page.text.match(/class="occ-status green">OK<\/span>/g) || []).length, 20);
    assert.equal((await repo.check('availability', previousDay)).notes, 'Existing website edit');

    body = sheet({ firstStatus: 'Issue', addDate: true });
    assert.equal((await viewer.get('/inventory-sync-status')).body.revision, initial);
    now += 60_001;
    const polls = await Promise.all([viewer.get('/inventory-sync-status'), viewer.get('/inventory-sync-status')]);
    const updated = polls[0].body.revision;
    assert.match(updated, /^[a-f0-9]{64}$/);
    assert.notEqual(updated, initial);
    assert.equal(polls[1].body.revision, updated);
    assert.equal(downloads, 2);
    const corrected = await repo.check('availability', day);
    assert.equal(corrected.version, 3);
    assert.equal(corrected.statuses['T.MIC.01'], 'Issue');
    assert.equal((await repo.check('availability', nextDay)).statuses['T.MIC.01'], 'Not Checked');
    const dashboard = await viewer.get('/occ-dashboard').query({ work_date: day });
    assert.equal(dashboard.status, 200);
    assert.ok(dashboard.text.includes('data-inventory-sync-revision="' + updated + '"'));
    const exported = await viewer.get('/occ-export').query({ kind: 'availability', work_date: day })
      .buffer(true).parse((res, done) => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
        res.on('error', done);
      });
    assert.equal(exported.status, 200);
    assert.ok(readSpreadsheetTables(exported.body, 'xlsx').rows.some(row => row[0] === day && row[1] === 'Issue'));

    await repo.saveCheck('availability', {
      work_date: day, version: String(corrected.version), notes: 'New website edit',
      ...Object.fromEntries(OCC_ITEMS.map((_, index) => ['status_' + index, 'OK'])),
    });
    now += 60_001;
    body = 'Invalid CSV';
    assert.equal((await viewer.get('/inventory-sync-status')).body.revision, updated);
    assert.ok(await repo.check('availability', nextDay));

    now += 60_001;
    body = sheet();
    await viewer.get('/inventory-sync-status').expect(200);
    assert.equal((await repo.check('availability', day)).notes, 'New website edit');
  } finally {
    await db.close();
  }
});
