import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../backend/src/app.js';
import { CCTV_SITES, CctvRepository } from '../backend/src/cctv.js';
import { createCctvSheetSync } from '../backend/src/cctv-sync.js';
import { database, initialize } from '../backend/src/db.js';
import { xlsx } from '../backend/src/spreadsheet.js';

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const day = '2026-07-31';
const nextDay = '2026-08-01';

function workbook({ secondDay = false, removeBcp = false, remark = '' } = {}) {
  const headers = ['', ...CCTV_SITES.flatMap(site => [site, '', '', '', ''])];
  const columns = ['Date', ...CCTV_SITES.flatMap(() => ['Total', 'CCTV DOWN', 'CCTV ON', 'Availability', 'Remarks'])];
  const reports = [46234, ...CCTV_SITES.flatMap(site => {
    if (site === 'BCP' && removeBcp) return ['', '', '', '', ''];
    return site === 'ACP' && remark ? [8, 2, 6, 0.75, remark] : [8, '', 8, 1, ''];
  })];
  const rows = secondDay ? [headers, columns, reports, [nextDay, 8, 1, 7, 0.875, 'ACP-PIT-1']] : [headers, columns, reports];
  return Buffer.from(xlsx(rows, { name: 'Sheet1' }));
}

test('CCTV pages refresh the source and retain manual reports and the last valid sync', async () => {
  const db = await database({ url: '', dataDir: null });
  try {
    await initialize(db);
    let now = Date.now();
    let bytes = workbook();
    let downloads = 0;
    const fetchSheet = async () => {
      downloads++;
      return bytes
        ? new Response(bytes, { headers: { 'Content-Type': MIME } })
        : new Response('Unavailable', { status: 503 });
    };
    const syncCctv = createCctvSheetSync({ fetchSheet, now: () => now });
    const app = createApp({ db, syncCctv });
    const user = request.agent(app);
    assert.equal((await request(app).post('/cctv-sync-status')).status, 303);
    assert.equal(downloads, 0);
    const setup = await user.get('/setup');
    const csrf = setup.text.match(/name="csrf" value="([a-f0-9]{64})"/)[1];
    const password = 'Cctv-Sync-Test-2026';
    const created = await user.post('/setup').type('form').send({
      csrf, name: 'CCTV Sync', username: 'cctv.sync', password, password_confirmation: password,
    });
    assert.equal(created.status, 303);
    const viewer = request(app);
    const page = await viewer.get('/occ-cctv');
    assert.equal(page.status, 200, page.text);
    const initial = page.text.match(/data-cctv-sync-revision="([a-f0-9]{64})"/)[1];
    assert.equal(downloads, 1);
    const repo = new CctvRepository(db);
    assert.equal((await repo.get('ACP', day)).availability_percent, 100);
    await repo.save({ site: 'HO', work_date: day, version: '1', total_count: '8', remarks: 'Input website' });

    bytes = workbook({ secondDay: true, removeBcp: true, remark: 'ACP-PIT-1 dan ACP-PIT-2' });
    assert.equal((await viewer.get('/cctv-sync-status')).body.revision, initial);
    now += 60_001;
    const polls = await Promise.all([user.get('/cctv-sync-status'), user.get('/cctv-sync-status')]);
    const updated = polls[0].body.revision;
    assert.match(updated, /^[a-f0-9]{64}$/);
    assert.notEqual(updated, initial);
    assert.equal(polls[1].body.revision, updated);
    assert.equal(downloads, 2);
    const corrected = await repo.get('ACP', day);
    assert.equal(corrected.version, 2);
    assert.equal(corrected.availability_percent, 75);
    assert.equal((await repo.get('ACP', nextDay)).down_count, 1);
    assert.equal((await repo.get('HO', day)).remarks, 'Input website');
    assert.equal(await repo.get('BCP', day), null);
    assert.equal((await repo.get('BCP', day, { includeRemoved: true })).version, 2);
    const visible = await user.get('/occ-cctv?from=' + day + '&to=' + nextDay);
    assert.match(visible.text, /ACP-PIT-1 dan ACP-PIT-2/);
    assert.doesNotMatch(visible.text, /data-report-site="BCP"/);
    const blank = await user.get('/cctv-report-data?site=BCP&work_date=' + day);
    assert.equal(blank.body.row.version, 2);
    assert.equal(blank.body.row.remarks, '');

    bytes = null;
    now += 60_001;
    assert.equal((await user.get('/cctv-sync-status')).body.revision, updated);
    assert.equal((await repo.get('ACP', day)).availability_percent, 75);
    assert.equal(await repo.get('BCP', day), null);

    bytes = workbook({ secondDay: true, remark: 'ACP-PIT-1 dan ACP-PIT-2' });
    now += 60_001;
    assert.equal((await user.get('/cctv-sync-status')).status, 200);
    assert.equal((await repo.get('BCP', day)).version, 3);
    assert.equal((await repo.get('ACP', day)).version, 2);
    assert.equal((await repo.get('HO', day)).source, 'manual');
  } finally {
    await db.close();
  }
});
