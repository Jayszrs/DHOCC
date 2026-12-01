import {createHash,randomUUID} from 'node:crypto';
import {readSpreadsheetTables} from './spreadsheet.js';
import {HttpError,date,text} from './validation.js';
import {audit} from './db.js';

const clean=v=>String(v??'').replace(/\s+/g,' ').trim();
const key=v=>clean(v).toLowerCase();
const person=v=>/^[\s\ufffd\u2014-]*$/.test(clean(v))?'':clean(v);
const finished=v=>['closed','resolved'].includes(key(v));
const slaMet=v=>key(v)==='met';
export const DHSM_TICKET_GROUPS={
 all:{label:'Total tiket'},
 open:{label:'Tiket terbuka',matches:ticket=>!finished(ticket.status)},
 closed:{label:'Tiket selesai',matches:ticket=>finished(ticket.status)},
 'sla-met':{label:'SLA terpenuhi',matches:ticket=>slaMet(ticket.sla)},
};
export const DHSM_HEADERS=['Ticket','Priority','Title','Site','Category','Requester','Group','Engineer','Status','SLA','Created','Aging'];
const months={jan:1,january:1,januari:1,feb:2,february:2,februari:2,mar:3,march:3,maret:3,apr:4,april:4,may:5,mei:5,jun:6,june:6,juni:6,jul:7,july:7,juli:7,aug:8,august:8,agu:8,agustus:8,sep:9,september:9,oct:10,october:10,okt:10,oktober:10,nov:11,november:11,dec:12,december:12,des:12,desember:12};
function reportDay({filename='',reportDate=''}={}){
 if(reportDate)return dhsmDate(reportDate);
 const match=String(filename).match(/(?:^|[-_])((?:19|20)\d{2})(\d{2})(\d{2})(?=[-_ .]|$)/);
 if(!match)return '';
 return dhsmDate(`${match[1]}-${match[2]}-${match[3]}`);
}
export function dhsmCreatedDate(value,asOf='',date1904=false){
 const source=clean(value);
 if(/^\d+(\.\d+)?$/.test(source))return dhsmDate(source,date1904);
 if(/^\d{4}-\d{2}-\d{2}(?:[T ]|$)/.test(source))return dhsmDate(source.slice(0,10));
 if(/^\d{1,2}\/\d{1,2}\/\d{4}(?: |$)/.test(source))return dhsmDate(source.split(' ')[0]);
 const match=source.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(?:(\d{4})\s+)?(\d{1,2}):(\d{2})(?::\d{2})?$/);
 if(!match||!months[key(match[2])]||Number(match[4])>23||Number(match[5])>59)throw new HttpError(422,'Created harus berupa tanggal/jam DHSM, misalnya 27 Nov 08:17.');
 if(!match[3]&&!asOf)throw new HttpError(422,'Tahun pada Created belum tersedia. Pertahankan nama ekspor asli, misalnya incidents-management-20261127-0817.xlsx, atau isi Tanggal laporan saat impor.');
 let year=Number(match[3]||asOf.slice(0,4));
 const month=String(months[key(match[2])]).padStart(2,'0'),day=match[1].padStart(2,'0');
 let result=dhsmDate(`${year}-${month}-${day}`);
 if(!match[3]&&result>asOf){
  if((Date.parse(result)-Date.parse(asOf))/86400000<180)throw new HttpError(422,'Tanggal Created melewati tanggal laporan. Periksa nama file atau Tanggal laporan.');
  result=dhsmDate(`${year-1}-${month}-${day}`);
 }
 return result;
}
export const dhsmNumber=v=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:0}).format(v);
export const dhsmPercent=v=>v===null?'—':new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(v)+'%';
export function dhsmDate(value,date1904=false){
 let day=clean(value);
 if(/^\d+(\.\d+)?$/.test(day)){
  const serial=Number(day);if(serial<1||serial>2950000)throw new HttpError(422,'Tanggal Excel di luar batas.');
  day=new Date(Date.parse(date1904?'1904-01-01':'1899-12-30')+Math.floor(serial)*86400000).toISOString().slice(0,10);
 }else if(/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(day)){const[d,m,y]=day.split('/');day=`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;}
 return date({day},'day');
}
export function dhsmFilters(input={}){
 const filters={from:date(input,'from',false)||'',to:date(input,'to',false)||''};
 if(filters.from&&filters.to&&filters.from>filters.to)throw new HttpError(422,'Tanggal mulai harus sebelum atau sama dengan tanggal akhir.');
 for(const field of ['report','site','status','category','priority','search','issue'])filters[field]=text(input,field,field==='issue'?500:200);
 return filters;
}
export function filterDhsm(rows,f){return rows.filter(r=>(!f.from||r.created_date>=f.from)&&(!f.to||r.created_date<=f.to)&&['site','status','category','priority'].every(k=>!f[k]||key(r[k])===key(f[k]))&&(!f.issue||key(r.title)===key(f.issue))&&(!f.search||key([r.ticket,r.title,r.engineer,r.requester,r.group].join(' ')).includes(key(f.search))));}
export function groupDhsmTickets(rows,field){
 const groups=new Map();
 for(const ticket of rows){
  const label=ticket[field]||'Belum diisi',id=key(label);
  const group=groups.get(id)||{label,count:0,open:0};
  group.count++;
  if(!finished(ticket.status)) group.open++;
  groups.set(id,group);
 }
 return [...groups.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
}
export function summarizeDhsm(rows){
 const group=field=>groupDhsmTickets(rows,field);
 let cumulative=0;const issues=group('title').map((r,i)=>({...r,rank:i+1,cumulative:cumulative+=r.count,percent:rows.length?cumulative/rows.length*100:0}));
 const met=rows.filter(r=>slaMet(r.sla)).length,breached=rows.filter(r=>key(r.sla)==='breached').length,closed=rows.filter(r=>finished(r.status)).length;
 const days=new Map();for(const r of rows){const d=days.get(r.created_date)||{date:r.created_date,total:0,open:0};d.total++;if(!finished(r.status))d.open++;days.set(r.created_date,d);}
 const trend=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
 return {total:rows.length,closed,open:rows.length-closed,met,breached,assessed:met+breached,sla:met+breached?met/(met+breached)*100:null,issues,sites:group('site'),statuses:group('status'),categories:group('category'),slas:group('sla'),priorities:group('priority'),trend,coverage:{from:trend[0]?.date||'',to:trend.at(-1)?.date||''},focus:issues.findIndex(r=>r.percent>=80)+1};
}
function sourcePareto(sheet,date1904,tickets){
 if(!sheet)return null;
 const rows=sheet.rows,field=name=>{for(const row of rows){const index=row.findIndex(cell=>key(cell)===name);if(index>=0)return row[index+1];}};
 const from=field('start date'),to=field('end date');if(!from||!to)return {sheet:sheet.name,verified:false,note:'Filter tanggal pada sheet Pareto belum terisi.'};
 const filters={from:dhsmDate(from,date1904),to:dhsmDate(to,date1904),status:key(field('status'))==='all'?'':clean(field('status'))};
 const header=rows.findIndex(r=>key(r[0])==='incident title'&&key(r[1])==='count');
 const sourceRows=header<0?[]:rows.slice(header+1).filter(r=>clean(r[0])&&Number(r[1])>0).map(r=>({title:clean(r[0]),count:Number(r[1])}));
 const summary=summarizeDhsm(filterDhsm(tickets,filters));
 const cachedTotal=Number(field('total incidents')),cachedShare=Number(field('top issue share'));
 const verified=sourceRows.length===summary.issues.length&&sourceRows.every(r=>summary.issues.some(i=>key(i.label)===key(r.title)&&i.count===r.count))&&cachedTotal===summary.total&&Math.abs(cachedShare-(summary.issues[0]?.count||0)/(summary.total||1))<0.00001;
 return {sheet:sheet.name,...filters,total:cachedTotal,topShare:cachedShare,rows:sourceRows,verified,note:verified?'Sesuai dengan data tiket pada sheet Incidents Management.':'Hasil tersimpan pada Pareto berbeda dari data tiket. Grafik website dihitung ulang dari tiket.'};
}
export function parseDhsm(bytes,extension='xlsx',options={}){
 if(extension!=='xlsx')throw new HttpError(422,'Pilih file Excel .xlsx hasil ekspor DHSM.');
 const workbook=readSpreadsheetTables(bytes,extension);
 const sheet=workbook.sheets.find(s=>key(s.name)==='incidents management')
  ||workbook.sheets.find(s=>key(s.name)==='service requests');
 if(!sheet)throw new HttpError(422,'Sheet Incidents Management atau Service Requests tidak ditemukan. Gunakan file ekspor asli DHSM.');
 const fields=['ticket','priority','title','site','category','requester','group','engineer','status','sla','created','aging','created date'];
 const header=sheet.rows.findIndex(r=>['ticket','title','status','site'].every(name=>r.some(v=>key(v)===name))&&r.some(v=>['created date','created'].includes(key(v))));
 if(header<0)throw new HttpError(422,'Header data tiket DHSM tidak lengkap. Periksa kolom Ticket, Title, Status, Site, dan Created.');
 const columns=sheet.rows[header].map(key),seen=new Map(),asOf=reportDay(options);let duplicates=0;
 for(const[index,cells]of sheet.rows.slice(header+1).entries()){
  if(!cells.some(v=>clean(v)))continue;
  if(seen.size>=50000)throw new HttpError(422,'Maksimal 50.000 tiket per impor. Pisahkan laporan menjadi beberapa minggu.');
  const raw=Object.fromEntries(fields.map(f=>[f,cells[columns.indexOf(f)]??'']));
  try{
   const record=Object.fromEntries(fields.filter(f=>f!=='created date').map(f=>[f,clean(raw[f])]));
   for(const f of ['ticket','title','site','status'])if(!record[f])throw new HttpError(422,`Kolom ${f} kosong.`);
   if(record.ticket.length>100||record.title.length>500||Object.values(record).some(v=>v.length>5000))throw new HttpError(422,'Isian tiket terlalu panjang.');
   record.ticket=record.ticket.toUpperCase();record.site=record.site.toUpperCase();
   record.created_date=clean(raw['created date'])?dhsmDate(raw['created date'],workbook.date1904):dhsmCreatedDate(raw.created,asOf,workbook.date1904);record.group=person(record.group);record.engineer=person(record.engineer);record.raw=raw;
   const previous=seen.get(record.ticket);
   if(previous){if(JSON.stringify(previous)!==JSON.stringify(record))throw new HttpError(422,`Nomor ${record.ticket} berulang dengan isi berbeda. Perbaiki duplikasi di Excel.`);duplicates++;}else seen.set(record.ticket,record);
  }catch(error){if(error.status)throw new HttpError(422,`Data tiket urutan ${index+1}: ${error.message}`);throw error;}
 }
 const tickets=[...seen.values()];if(!tickets.length)throw new HttpError(422,`Sheet ${sheet.name} belum berisi tiket.`);
 const summary=summarizeDhsm(tickets),pareto=sourcePareto(workbook.sheets.find(s=>key(s.name)==='pareto analysis'),workbook.date1904,tickets);
 return {tickets,from:summary.coverage.from,to:summary.coverage.to,reportDate:asOf||summary.coverage.to,duplicates,pareto,sheets:[sheet.name,...(pareto?[pareto.sheet]:[])]};
}

export class DhsmRepository{
 constructor(db,user=null){this.db=db;this.user=user;}
 async imports(){const iso=value=>value instanceof Date?value.toISOString().slice(0,10):String(value).slice(0,10);return (await this.db.query('SELECT * FROM fleetsync.dhsm_imports ORDER BY report_date DESC,imported_at DESC,id DESC')).rows.map(r=>({...r,report_date:iso(r.report_date),period_start:iso(r.period_start),period_end:iso(r.period_end)}));}
 async tickets(report='',db=this.db){
  return (await db.query(report?'SELECT data FROM fleetsync.dhsm_tickets WHERE import_id=$1':`SELECT DISTINCT ON(t.ticket_id) t.data FROM fleetsync.dhsm_tickets t JOIN fleetsync.dhsm_imports i ON i.id=t.import_id ORDER BY t.ticket_id,i.report_date DESC,i.imported_at DESC,i.id DESC`,report?[report]:[])).rows.map(r=>r.data);
 }
 async import(bytes,{filename='Laporan DHSM.xlsx',reportDate=''}={}){
  const parsed=parseDhsm(bytes,filename.split('.').at(-1).toLowerCase(),{filename,reportDate}),hash=createHash('sha256').update(bytes).digest('hex');
  const snapshot=parsed.reportDate;
  if(snapshot<parsed.to)throw new HttpError(422,'Tanggal laporan tidak boleh sebelum tanggal tiket terakhir pada Excel.');
  return this.db.transaction(async tx=>{
   await tx.query("INSERT INTO fleetsync.app_settings(setting_key,setting_value) VALUES('dhsm_import_lock','1') ON CONFLICT DO NOTHING");
   await tx.query("SELECT setting_key FROM fleetsync.app_settings WHERE setting_key='dhsm_import_lock' FOR UPDATE");
   const existing=(await tx.query('SELECT id,ticket_count FROM fleetsync.dhsm_imports WHERE file_hash=$1',[hash])).rows[0];if(existing)return {...existing,already:true};
   const current=new Map((await this.tickets('',tx)).map(r=>[r.ticket,r])),added=parsed.tickets.filter(r=>!current.has(r.ticket)).length;
   const id=randomUUID(),metadata={sheets:parsed.sheets,pareto:parsed.pareto,duplicates:parsed.duplicates,added,overlap:parsed.tickets.length-added};
   await tx.query('INSERT INTO fleetsync.dhsm_imports(id,file_hash,filename,report_date,period_start,period_end,ticket_count,metadata,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,hash,filename.slice(0,180),snapshot,parsed.from,parsed.to,parsed.tickets.length,JSON.stringify(metadata),this.user?.id||null]);
   await tx.query('INSERT INTO fleetsync.dhsm_tickets(import_id,ticket_id,data) SELECT $1,x.ticket,x.data FROM jsonb_to_recordset($2::jsonb) AS x(ticket text,data jsonb)',[id,JSON.stringify(parsed.tickets.map(r=>({ticket:r.ticket,data:r})))]);
   await audit(tx,this.user?.id||null,'import','dhsm',id,{filename,tickets:parsed.tickets.length,added,overlap:metadata.overlap});
   return {id,ticket_count:parsed.tickets.length,added,overlap:metadata.overlap,already:false};
  });
 }
 async dashboard(filters){
  const imports=await this.imports();if(filters.report&&!imports.some(i=>i.id===filters.report))throw new HttpError(404,'Laporan DHSM tidak ditemukan.');
  const all=await this.tickets(filters.report),rows=filterDhsm(all,filters).sort((a,b)=>b.created_date.localeCompare(a.created_date)||b.ticket.localeCompare(a.ticket));
  const options={};for(const field of ['site','status','category','priority'])options[field]=[...new Set(all.map(r=>r[field]).filter(Boolean))].sort();
  return {imports,selectedImport:imports.find(i=>i.id===filters.report)||null,rows,summary:summarizeDhsm(rows),options,allCount:all.length,coverage:summarizeDhsm(all).coverage};
 }
}
