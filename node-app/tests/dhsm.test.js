import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import request from 'supertest';
import {database,initialize} from '../backend/src/db.js';
import {createApp} from '../backend/src/app.js';
import {reportWorkbook} from '../backend/src/report-workbook.js';
import {readSpreadsheetTables} from '../backend/src/spreadsheet.js';
import {parseDhsm,summarizeDhsm,filterDhsm,dhsmDate,dhsmFilters,DhsmRepository,dhsmCreatedDate} from '../backend/src/dhsm.js';

const headers=['Ticket','Priority','Title','Site','Category','Requester','Group','Engineer','Status','SLA','Created','Aging','Created Date'];
const records=[
 ['INC001','P1','Network down','BCP','Network','Requester','IT','Engineer','Closed','Met','26 Nov 08:00','1d','46352'],
 ['INC002','P3','Network down','BCP','Network','Requester','�','�','New','Not Started','26 Nov 09:00','23h','46352'],
 ['INC003','P2','Printer error','JKT','Hardware','Requester','IT','Engineer','Resolved','Breached','27 Nov 08:00','1h','46353'],
];
const workbook=(rows=records)=>reportWorkbook([
 {name:'Incidents Management',rows:[headers,...rows]},
 {name:'Pareto Analysis',rows:[['Start Date','46352',null,'Metric','Value'],['End Date','46352',null,'Total Incidents',2],['Status','All',null,'Top Issue Share',1],['Incident Title','Count','Cumulative','Cumulative %','80% Reference'],['Network down',2,2,1,.8],['#N/A','','','','#N/A']]},
 {name:'Pareto Lists',rows:[['Helper only'],['No tickets here']]},
]);

test('DHSM parses both report sheets, checks source Pareto and calculates assessed SLA only',()=>{
 const parsed=parseDhsm(workbook()),summary=summarizeDhsm(parsed.tickets);
 assert.equal(parsed.tickets.length,3);assert.deepEqual(parsed.sheets,['Incidents Management','Pareto Analysis']);
 assert.equal(parsed.from,'2026-11-26');assert.equal(parsed.to,'2026-11-27');assert.equal(parsed.pareto.verified,true);assert.equal(parsed.pareto.total,2);
 assert.equal(parsed.tickets[1].engineer,'');assert.equal(parsed.tickets[1].raw.engineer,'�');
 assert.equal(summary.total,3);assert.equal(summary.closed,2);assert.equal(summary.open,1);assert.equal(summary.sla,50);assert.equal(summary.assessed,2);
 assert.equal(summary.issues.at(-1).percent,100);assert.equal(summary.focus,2);
 assert.equal(filterDhsm(parsed.tickets,{from:'2026-11-26',to:'2026-11-26'}).length,2);
 assert.equal(filterDhsm(parsed.tickets,{site:'bcp',status:'new'}).length,1);
 assert.equal(filterDhsm(parsed.tickets,{issue:'Network down',search:'inc002'}).length,1);
 assert.equal(summarizeDhsm([]).sla,null);assert.equal(summarizeDhsm([]).focus,0);
 assert.equal(dhsmDate('46352'),'2026-11-26');assert.equal(dhsmDate('1',true),'1904-01-02');
 assert.equal(dhsmDate('26/11/2026'),'2026-11-26');
 assert.throws(()=>dhsmDate('31/11/2026'),error=>error.status===422);
 assert.throws(()=>dhsmFilters({from:'2026-11-27',to:'2026-11-26'}),error=>error.status===422);
 assert.throws(()=>parseDhsm(workbook(),'csv'),error=>error.status===422);
 assert.throws(()=>parseDhsm(reportWorkbook([{name:'Wrong sheet',rows:[headers,...records]}])),error=>error.status===422);
 const conflicting=records.map(r=>[...r]);conflicting.push([...records[0]]);conflicting.at(-1)[8]='New';
 assert.throws(()=>parseDhsm(workbook(conflicting)),/berulang dengan isi berbeda/);
 assert.equal(parseDhsm(workbook([...records,records[0]])).duplicates,1);
 const stale=records.map(r=>[...r]);stale[0][2]='Different issue';assert.equal(parseDhsm(workbook(stale)).pareto.verified,false);
});

test('original twelve-column DHSM export imports directly without helper cells or Pareto formulas',()=>{
 const bytes=reportWorkbook([{name:'Incidents Management',rows:[headers.slice(0,12),...records.map(r=>r.slice(0,12))]}]),copy=Buffer.from(bytes);
 const parsed=parseDhsm(bytes,'xlsx',{filename:'incidents-management-20261127-0817.xlsx'});
 assert.equal(parsed.tickets.length,3);assert.equal(parsed.reportDate,'2026-11-27');assert.equal(parsed.pareto,null);assert.equal(parsed.tickets[0].created_date,'2026-11-26');assert.equal(parsed.tickets[2].created_date,'2026-11-27');assert.deepEqual(bytes,copy);
 assert.equal(parsed.tickets[0].created,'26 Nov 08:00');assert.equal(parsed.tickets[0].raw.aging,'1d');
 assert.equal(parseDhsm(bytes,'xlsx',{reportDate:'2026-11-28'}).reportDate,'2026-11-28');
 assert.throws(()=>parseDhsm(bytes),/Tahun pada Created belum tersedia/);
 assert.equal(dhsmCreatedDate('31 Dec 23:59','2027-01-02'),'2026-12-31');
 assert.equal(dhsmCreatedDate('01 Jan 08:00','2027-01-02'),'2027-01-01');
 assert.equal(dhsmCreatedDate('27 Nov 2026 08:17'),'2026-11-27');
 assert.equal(dhsmCreatedDate('2026-11-27 08:17'),'2026-11-27');
 assert.equal(dhsmCreatedDate('1','',true),'1904-01-02');
 assert.throws(()=>dhsmCreatedDate('28 Nov 08:17','2026-11-27'),/melewati tanggal laporan/);
 assert.throws(()=>dhsmCreatedDate('31 Nov 08:17','2026-11-27'),error=>error.status===422);
 assert.throws(()=>dhsmCreatedDate('27 Nov 24:17','2026-11-27'),error=>error.status===422);
});

test('DHSM weekly imports deduplicate, retain snapshots, filter/export all results and enforce access',async()=>{
 const db=await database({url:'',dataDir:null});await initialize(db);
 try{
  await db.query("INSERT INTO fleetsync.users(name,username,password_hash,is_admin,can_edit_data) VALUES('DHSM Owner','jayszrs','unused',true,true),('DHSM Editor','dhsm.editor','unused',false,true),('Jaelani','dhsm.admin','unused',true,true)");
  const cookie=async user=>{const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await db.query("INSERT INTO fleetsync.sessions(id,user_id,csrf,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",[createHash('sha256').update(token).digest('hex'),user,csrf]);return {token,csrf};};
  const editor=await cookie(1),viewer=await cookie(2),otherAdmin=await cookie(3),app=createApp({db});
  const get=(path,session=editor)=>request(app).get(path).set('Cookie','fleetsync_node='+session.token);
  const post=(session=editor)=>request(app).post('/dhsm-import').set('Cookie','fleetsync_node='+session.token);
  const empty=await get('/dhsm-dashboard');assert.equal(empty.status,200,empty.text);assert.match(empty.text,/Mulai dari laporan mingguan pertama/);
  assert.equal((await get('/dhsm-dashboard',viewer)).status,200);assert.equal((await get('/dhsm-import',viewer)).status,403);
  assert.equal((await post(viewer).field('csrf',viewer.csrf).attach('spreadsheet',workbook(),'weekly.xlsx')).status,403);
  const invalidCsrf=await post().field('csrf','invalid').attach('spreadsheet',workbook(),'weekly.xlsx');assert.ok([419,403].includes(invalidCsrf.status));
  const sourceWorkbook=workbook();
  const uploaded=await post().field('csrf',editor.csrf).attach('spreadsheet',sourceWorkbook,'weekly.xlsx');assert.equal(uploaded.status,303,uploaded.text);assert.match(uploaded.headers.location,/dhsm-dashboard\?report=/);
  const repo=new DhsmRepository(db,{id:1}),first=(await repo.imports())[0];assert.equal(first.report_date,'2026-11-27');assert.equal(first.metadata.pareto.verified,true);
  const firstPage=await get(uploaded.headers.location);assert.equal(firstPage.status,200,firstPage.text);assert.match(firstPage.text,/data-dhsm-total>3</);assert.match(firstPage.text,/data-dhsm-open>1</);assert.match(firstPage.text,/data-dhsm-sla>50%</);assert.match(firstPage.text,/name="from"/);assert.match(firstPage.text,/data-auto-filter/);
  assert.match(firstPage.text,/name="report"/);assert.match(firstPage.text,/class="dhsm-history"/);assert.match(firstPage.text,/href="\/dhsm-import"/);
  for(const other of [viewer,otherAdmin]){
   const combined=await get('/dhsm-dashboard',other);
   assert.equal(combined.status,200);assert.doesNotMatch(combined.text,/name="report"|class="dhsm-history"|weekly\.xlsx|href="\/dhsm-import"/);
   assert.equal((await get('/dhsm-import',other)).status,403);
   assert.equal((await post(other).field('csrf',other.csrf).attach('spreadsheet',sourceWorkbook,'weekly.xlsx')).status,403);
   assert.equal((await get(uploaded.headers.location,other)).status,403);
   assert.equal((await get('/dhsm-export?report='+first.id,other)).status,403);
  }
  const same=await repo.import(sourceWorkbook,{filename:'same.xlsx'});assert.equal(same.already,true);assert.equal((await repo.imports()).length,1);
  const nextRows=[...records.map(r=>[...r]),['INC004','P3','Account request','ACP','Access','Requester','','','Assigned','Paused','28 Nov 08:00','1h','46354']];
  nextRows[1][8]='Resolved';nextRows[1][9]='Met';
  const next=await repo.import(workbook(nextRows),{filename:'next.xlsx'});assert.equal(next.added,1);assert.equal(next.overlap,3);
  assert.equal((await repo.dashboard(dhsmFilters())).summary.total,4);assert.equal((await repo.dashboard(dhsmFilters())).summary.open,1);
  assert.equal((await repo.dashboard(dhsmFilters({report:first.id}))).summary.open,1);
  assert.equal((await repo.dashboard(dhsmFilters({report:first.id}))).summary.total,3);
  const older=records.map(r=>[...r]);older[1][8]='Pending';
  await repo.import(workbook(older),{filename:'older-uploaded-last.xlsx'});
  assert.equal((await repo.tickets()).find(r=>r.ticket==='INC002').status,'Resolved');
  const query='from=2026-11-26&to=2026-11-26&site=BCP';const filtered=await get('/dhsm-dashboard?'+query);
  assert.equal(filtered.status,200,filtered.text);assert.match(filtered.text,/data-dhsm-total>2</);assert.doesNotMatch(filtered.text,/data-dhsm-ticket="INC003"/);
  const output=await get('/dhsm-export?'+query).buffer(true).parse((response,done)=>{const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>done(null,Buffer.concat(chunks)));});
  assert.equal(output.status,200);assert.equal(output.headers['content-type'],'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');assert.equal(Number(output.headers['content-length']),output.body.length);assert.equal(output.body.subarray(0,4).toString('hex'),'504b0304');assert.equal(output.headers['cache-control'],'no-store, no-transform');assert.equal(output.headers.etag,undefined);assert.match(output.headers['content-disposition'],/DHSM_2026-11-26_2026-11-26.xlsx/);
  const tables=readSpreadsheetTables(output.body,'xlsx');const tickets=tables.sheets.find(s=>s.name==='Incidents Management').rows.filter(r=>/^INC\d+$/.test(r[0]));assert.deepEqual(tickets.map(r=>r[0]),['INC002','INC001']);assert.equal(parseDhsm(output.body).pareto.verified,true);
  const daily=tables.sheets.find(s=>s.name==='Status Daily').rows;
  assert.deepEqual(daily.find(r=>r[0]==='46352').slice(0,4),['46352','2','0','2']);
  assert.deepEqual(daily.filter(r=>r[4]==='46352').map(r=>r.slice(5,7)),[['Closed','1'],['Resolved','1']]);
  assert.equal((await get('/dhsm-dashboard?from=2026-11-28&to=2026-11-26')).status,422);
  assert.equal((await get('/dhsm-dashboard?report=missing')).status,404);
  assert.equal((await get('/dhsm-dashboard?site=none')).status,200);
  const before=(await repo.imports()).length;const bad=await post().field('csrf',editor.csrf).attach('spreadsheet',reportWorkbook([{name:'Wrong',rows:[['Wrong'],['No tickets']]}]),'bad.xlsx');assert.equal(bad.status,422,bad.text);assert.equal((await repo.imports()).length,before);
  const guest=request(app),anonymous=await guest.get('/dhsm-dashboard?'+query);
  assert.equal(anonymous.status,200);assert.match(anonymous.text,/data-dhsm-total>2</);assert.match(anonymous.text,/href="\/dhsm-import"/);assert.match(anonymous.text,/href="\/dhsm-export/);
  assert.doesNotMatch(anonymous.text,/name="report"|class="dhsm-history"|weekly\.xlsx/);
  assert.equal((await guest.get(uploaded.headers.location)).status,403);
  const ticketIds=html=>[...html.matchAll(/data-dhsm-ticket="([^"]+)"/g)].map(match=>match[1]);
  for(const [group,expected] of [
   ['all',['INC004','INC003','INC002','INC001']],
   ['open',['INC004']],
   ['closed',['INC003','INC002','INC001']],
   ['sla-met',['INC002','INC001']],
  ]){
   assert.ok(anonymous.text.includes('tickets='+group+'#dhsm-tickets'));
   const drilldown=await guest.get('/dhsm-dashboard?tickets='+group);
   assert.equal(drilldown.status,200);assert.deepEqual(ticketIds(drilldown.text),expected);
   assert.match(drilldown.text,/data-dhsm-total>4</);
   assert.match(drilldown.text,/id="dhsm-tickets"/);
  }
  const closed=await guest.get('/dhsm-dashboard?tickets=closed&'+query);
  assert.deepEqual(ticketIds(closed.text),['INC002','INC001']);
  assert.match(closed.text,/Tiket per site[\s\S]*BCP<strong>2<\/strong>/);
  assert.equal((await guest.get('/dhsm-dashboard?tickets=closed&status=New')).status,200);
  assert.equal((await guest.get('/dhsm-dashboard?tickets=unknown')).status,422);
  for(const route of ['/dhsm-import','/dhsm-export']) assert.equal((await guest.get(route)).headers.location,'/login',route);
  assert.equal((await guest.post('/dhsm-import')).headers.location,'/login');
  const requestRecord=['REQ260000311','P3','Account request','BCP','Account & Access','Fixture','','','Waiting Approval','Not Started','01 Dec 10:24','3m'];
  const requestWorkbook=reportWorkbook([{name:'Service requests',rows:[headers.slice(0,12),requestRecord]}]);
  const requestImport=await post().field('csrf',editor.csrf).attach('spreadsheet',requestWorkbook,'service-requests-20261201-1033.xlsx');
  assert.equal(requestImport.status,303,requestImport.text);
  const requestPage=await get(requestImport.headers.location);
  assert.equal(requestPage.status,200);assert.deepEqual(ticketIds(requestPage.text),[requestRecord[0]]);
  assert.equal((await repo.imports())[0].report_date,'2026-12-01');
  assert.ok(ticketIds((await guest.get('/dhsm-dashboard')).text).includes(requestRecord[0]));
 }finally{await db.close();}
});
