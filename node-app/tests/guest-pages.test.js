import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../backend/src/app.js';
import { database, initialize, one } from '../backend/src/db.js';

test('guests can navigate the workspace while private details and writes require a login', async () => {
  const db = await database({ url: '', dataDir: null });
  try {
    await initialize(db);
    await db.query("INSERT INTO fleetsync.users(name,username,password_hash,is_admin) VALUES('Fixture Account','account.fixture','ignored',true)");
    const nik = 'PRIVATE-ID-326';
    await db.query(
      "INSERT INTO fleetsync.lineups(id,site,work_date,unit,operator_name,nik,proof_ftw) VALUES('fixture','BCP','2026-11-12','DT2322','Fixture Operator',$1,'evidence/123_K.png')",
      [nik],
    );
    const operator = await one(db, "INSERT INTO fleetsync.operators(site,nik,name,unit) VALUES('BCP',$1,'Fixture Operator','DT2322') RETURNING id", [nik]);
    await db.query("INSERT INTO fleetsync.speed_units(unit) VALUES('DT2322') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO fleetsync.occ_assets(id,category,name,photos) VALUES('fixture','Camera','Fixture Camera',$1)", [
      JSON.stringify([{ name: 'Private evidence.jpg', path: 'uploads/private-photo.jpg' }]),
    ]);
    await db.query(`
      INSERT INTO fleetsync.occ_meetings(title,start_at,end_at,meeting_url,notes)
      VALUES('Fixture Meeting','2026-11-12T08:00:00+07:00','2026-11-12T09:00:00+07:00',
        'https://example.test/private-meeting','Private meeting notes')
    `);

    const guest = request(createApp({ db }));
    const dashboard = await guest.get('/dashboard');
    const routes = ['/lineup','/master','/speed-dashboard','/speed-daily','/speed-monthly','/speed-units',
      '/dhsm-dashboard','/occ-dashboard','/occ-cctv','/occ-availability','/occ-assets','/radio'];
    for (const route of routes) {
      assert.ok(dashboard.text.includes('href="' + route + '"'), route);
      const response = await guest.get(route);
      assert.equal(response.status, 200, route + ': ' + response.text.slice(-350));
      assert.equal(response.headers['set-cookie'], undefined, route);
    }
    const lineup = await guest.get('/lineup');
    assert.match(lineup.text, /Fixture Operator/);
    assert.match(lineup.text, /href="\/import"/);
    assert.doesNotMatch(lineup.text, /PRIVATE-ID-326|action="\/lineup-delete"/);
    assert.doesNotMatch((await guest.get('/lineup?search=' + nik)).text, /Fixture Operator/);
    assert.doesNotMatch((await guest.get('/master?search=' + nik)).text, /Fixture Operator/);
    const detail = await guest.get('/detail?id=fixture');
    assert.equal(detail.status, 200);
    assert.match(detail.text, /Lihat bukti dokumentasi/);
    assert.doesNotMatch(detail.text, /PRIVATE-ID-326|123_K.png/);
    const profile = await guest.get('/operator-form?id=' + operator.id);
    assert.equal(profile.status, 200);
    assert.match(profile.text, /Fixture Operator/);
    assert.doesNotMatch(profile.text, /PRIVATE-ID-326|action="\/operator-save"/);
    assert.equal((await guest.get('/speed-unit?unit=DT2322')).status, 200);
    const album = await guest.get('/occ-documentation?id=fixture');
    assert.equal(album.status, 200);
    assert.match(album.text, /Masuk untuk melihat foto/);
    assert.doesNotMatch(album.text, /Private evidence.jpg|private-photo.jpg/);
    const occ = await guest.get('/occ-dashboard?meeting_date=2026-11-12');
    assert.match(occ.text, /Fixture Meeting/);
    assert.doesNotMatch(occ.text, /private-meeting|Private meeting notes|private-photo.jpg/);
    assert.match((await guest.get('/radio')).text, /data-user-id="guest"[\s\S]*data-page="settings"/);

    for (const route of ['/lineup-form','/operator-form','/accounts','/audit','/media?path=evidence/123_K.png',
      '/speed-unit?unit=DT2322&tab=%20gps%20','/occ-photo?id=fixture','/cctv-report-form','/dhsm-import']) {
      assert.equal((await guest.get(route)).headers.location, '/login', route);
    }
    for (const route of ['/lineup-save','/operator-delete','/occ-save','/cctv-report-save','/radio/transcribe']) {
      assert.equal((await guest.post(route)).headers.location, '/login', route);
    }
  } finally {
    await db.close();
  }
});
