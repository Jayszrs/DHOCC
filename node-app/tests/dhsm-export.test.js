import test from 'node:test';
import assert from 'node:assert/strict';
import {unzipSync,strFromU8} from 'fflate';
import {XMLValidator} from 'fast-xml-parser';
import {dhsmWorkbook} from '../backend/src/dhsm-export.js';
import {parseDhsm,summarizeDhsm,DHSM_HEADERS} from '../backend/src/dhsm.js';
import {readSpreadsheetTables} from '../backend/src/spreadsheet.js';
const tickets=Array.from({length:67},(_,i)=>({ticket:'INC'+String(i+1).padStart(4,'0'),priority:'P3',title:i%2?'Printer error':'Network ? * ~',site:i%2?'BCP':'JKT',category:i%2?'Hardware':'Network',requester:'Requester',group:'IT',engineer:'Engineer',status:i%3?'Closed':'Assigned',sla:i%3?'Met':'Not Started',created:'27 Nov 08:17',aging:'1h',created_date:'2026-11-27'}));
test('DHSM Excel contains native charts, original source columns and cached formulas',()=>{
 const summary=summarizeDhsm(tickets),bytes=dhsmWorkbook({rows:tickets,summary},{from:'2026-11-27',to:'2026-11-27'}),parts=unzipSync(bytes),read=name=>strFromU8(parts[name]);
 for(const[name,content]of Object.entries(parts))if(name.endsWith('.xml')||name.endsWith('.rels'))assert.equal(XMLValidator.validate(strFromU8(content)),true,name);
 assert.equal(Object.keys(parts).filter(n=>/^xl\/charts\/chart\d+.xml$/.test(n)).length,5);
 assert.match(read('xl/worksheets/_rels/sheet1.xml.rels'),/Target="\.\.\/drawings\/drawing1.xml"/);
 assert.match(read('xl/drawings/_rels/drawing1.xml.rels'),/Target="\.\.\/charts\/chart5.xml"/);
 assert.match(read('xl/charts/chart1.xml'),/<c:barChart>/);assert.match(read('xl/charts/chart1.xml'),/<c:lineChart>/);assert.match(read('xl/charts/chart1.xml'),/0.8<\/c:v>/);
 assert.match(read('xl/charts/chart2.xml'),/<c:doughnutChart>/);assert.match(read('xl/charts/chart3.xml'),/<c:lineChart>/);assert.match(read('xl/charts/chart4.xml'),/<c:barDir val="bar"\/>/);
 assert.match(read('xl/worksheets/sheet4.xml'),/min="14" max="14"[^>]*hidden="1"/);
 assert.match(read('xl/worksheets/sheet2.xml'),/SUBSTITUTE\(SUBSTITUTE\(SUBSTITUTE/);
 const tables=readSpreadsheetTables(bytes,'xlsx');assert.deepEqual(tables.sheets.map(s=>s.name),['Dashboard DHSM','Pareto Analysis','Rekap','Incidents Management','Status Daily']);
 const raw=tables.sheets.find(s=>s.name==='Incidents Management');
 assert.deepEqual(raw.rows[0],['Ticket','Jenis Tiket',...DHSM_HEADERS.slice(1),'Created Date']);
 assert.equal(raw.rows.length,68);assert.equal(raw.rows[1][11],'27 Nov 08:17');
 const round=parseDhsm(bytes);assert.equal(round.tickets.length,67);assert.equal(round.pareto.verified,true);assert.equal(round.tickets[0].created_date,'2026-11-27');
 assert.match(read('xl/workbook.xml'),/fullCalcOnLoad="1"/);
 assert.match(read('xl/worksheets/sheet3.xml').replaceAll('&apos;',"'"),/<f>COUNTA\('Incidents Management'!\$A\$2:\$A\$68\)<\/f><v>67<\/v>/);
 assert.match(read('xl/worksheets/sheet1.xml'),/rowBreaks count="1"/);
 assert.match(read('xl/worksheets/sheet1.xml'),/location="&apos;Status Daily&apos;!A1"/);
});
test('DHSM omits empty columns and uses the compacted columns in daily and recap formulas',()=>{
 const rows=[
  {ticket:'INC1',title:'Network down',site:'JKT',status:'Closed',created_date:'2026-11-27',raw:{requester:'  ',group:'\uFFFD',engineer:'—'}},
  {ticket:'req2',title:'Network down',site:'JKT',status:'Waiting * ?',created_date:'2026-11-27',raw:{group:'-',aging:'1h'}},
  {ticket:'INC3',title:'Printer error',site:'JKT',status:'Resolved',created_date:'2026-11-29',raw:{engineer:' '}},
  {ticket:'TKT4',title:'Printer error',site:'JKT',status:'waiting * ?',created_date:'2026-11-29'},
 ];
 const summary=summarizeDhsm(rows),bytes=dhsmWorkbook({rows,summary}),parts=unzipSync(bytes);
 const sheets=Object.fromEntries(readSpreadsheetTables(bytes,'xlsx').sheets.map(sheet=>[sheet.name,sheet.rows]));
 const raw=sheets['Incidents Management'];
 assert.deepEqual(raw[0],['Ticket','Jenis Tiket','Title','Site','Status','Aging','Created Date']);
 assert.deepEqual(raw.slice(1).map(row=>row.slice(0,2)),[
  ['INC1','Incident'],['req2','Request'],['INC3','Incident'],['TKT4','Tidak diketahui'],
 ]);
 assert.equal(raw[2][5],'1h');
 assert.deepEqual(parseDhsm(bytes).tickets.map(ticket=>ticket.created_date),rows.map(ticket=>ticket.created_date));
 assert.equal(parseDhsm(bytes).pareto.verified,true);
 assert.deepEqual(sheets['Status Daily'].filter(row=>row[0]==='Total periode'||/^\d+$/.test(row[0])).map(row=>row.slice(0,4)),[
  ['Total periode','4','2','2'],['46353','2','1','1'],['46355','2','1','1'],
 ]);
 assert.deepEqual(sheets['Status Daily'].filter(row=>row[6]==='1').map(row=>row.slice(4,7)),[
  ['46353','Closed','1'],['46353','Waiting * ?','1'],['46355','Resolved','1'],['46355','waiting * ?','1'],
 ]);
 const read=name=>strFromU8(parts[`xl/worksheets/${name}.xml`]).replaceAll('&apos;',"'");
 assert.match(read('sheet4'),/min="7" max="7"[^>]*hidden="1"/);
 assert.match(read('sheet4'),/autoFilter ref="A1:F5"/);
 assert.match(read('sheet2'),/COUNTIF\('Incidents Management'!\$C\$2:\$C\$5,/);
 assert.match(read('sheet3'),/COUNTIF\('Incidents Management'!\$E\$2:\$E\$5,&quot;Closed&quot;\)/);
 assert.match(read('sheet3'),/<c r="L6" s="3"><f>\$O\$6<\/f><v>4<\/v>/);
 assert.match(read('sheet3'),/<c r="O9" s="3"><f>0<\/f><v>0<\/v>/);
 assert.match(read('sheet5'),/COUNTIFS\('Incidents Management'!\$G\$2:\$G\$5,E8,'Incidents Management'!\$E\$2:\$E\$5,/);
});
test('empty filtered DHSM workbook has zero totals and complete charts without formula errors',()=>{
 const bytes=dhsmWorkbook({rows:[],summary:summarizeDhsm([])},{from:'2026-12-01',to:'2026-12-02'}),parts=unzipSync(bytes);
 for(const[name,value]of Object.entries(parts))if(name.endsWith('.xml'))assert.doesNotMatch(strFromU8(value),/#DIV\/0!|#REF!|NaN|Infinity/,name);
 assert.throws(()=>parseDhsm(bytes),/belum berisi tiket/);
 const tables=readSpreadsheetTables(bytes,'xlsx');
 const raw=tables.sheets.find(s=>s.name==='Incidents Management');assert.deepEqual(raw.rows,[['Ticket','Jenis Tiket','Title','Site','Status','Created Date']]);
 const daily=tables.sheets.find(s=>s.name==='Status Daily');assert.ok(daily.rows.some(row=>row[0]==='Tidak ada tiket pada filter ini.'));
 assert.match(strFromU8(parts['xl/worksheets/sheet3.xml']),/IF\(\$O\$6=0,0,COUNTIF/);
});
