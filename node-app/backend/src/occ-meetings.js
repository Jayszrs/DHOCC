import {text,date,recordId,HttpError} from './validation.js';
import {one,audit} from './db.js';

const jakarta='Asia/Jakarta';
const localFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:jakarta,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clockFormat=new Intl.DateTimeFormat('id-ID',{timeZone:jakarta,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const monthFormat=new Intl.DateTimeFormat('id-ID',{timeZone:'UTC',month:'long',year:'numeric'});
const datesFormat=new Intl.DateTimeFormat('id-ID',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
const dayStart=day=>new Date(day+'T00:00:00+07:00').toISOString();
const dayAfter=(day,offset=1)=>new Date(new Date(day+'T00:00:00Z').valueOf()+86400000*offset).toISOString().slice(0,10);
export const meetingLocal=value=>value?localFormat.format(new Date(value)).replace(' ','T'):'';
export const meetingTime=value=>clockFormat.format(new Date(value));

export function meetingDays(row){
 const first=meetingLocal(row.start_at).slice(0,10),end=meetingLocal(row.end_at).slice(0,10);
 return [first,row.time_unspecified?dayAfter(end,-1):end];
}

export function meetingDateLabel(row){
 const [first,last]=meetingDays(row);
 return datesFormat.formatRange(new Date(first+'T00:00:00Z'),new Date(last+'T00:00:00Z'));
}

export function meetingMonth(month,offset=0){
 const first=date({first:month+'-01'},'first');
 const [year,number]=first.split('-').map(Number);
 const start=new Date(Date.UTC(year,number-1+offset,1)),end=new Date(Date.UTC(year,number+offset,1));
 return {id:start.toISOString().slice(0,7),label:monthFormat.format(start),first:start.toISOString().slice(0,10),days:(end-start)/86400000};
}

function meetingTimestamp(value){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw new HttpError(422,'Waktu meeting wajib valid.');
 date({day:value.slice(0,10)},'day');
 const parsed=new Date(value+':00+07:00');
 if(!Number.isFinite(parsed.valueOf())||meetingLocal(parsed)!==value)throw new HttpError(422,'Waktu meeting tidak valid.');
 return parsed.toISOString();
}

export function meetingInput(input){
 const title=text(input,'title',180,true),meeting_url=text(input,'meeting_url',2048),notes=text(input,'notes',10000);
 let start_at,end_at,time_unspecified=false;
 if(Object.hasOwn(input,'start_date')){
  const start=date(input,'start_date'),end=date(input,'end_date',false)||start;
  const startTime=text(input,'start_time',5),endTime=text(input,'end_time',5);
  if(end<start)throw new HttpError(422,'Tanggal selesai harus sama dengan atau setelah tanggal mulai.');
  if(Boolean(startTime)!==Boolean(endTime))throw new HttpError(422,'Isi jam mulai dan jam selesai, atau kosongkan keduanya.');
  time_unspecified=!startTime;
  start_at=time_unspecified?dayStart(start):meetingTimestamp(start+'T'+startTime);
  end_at=time_unspecified?dayStart(dayAfter(end)):meetingTimestamp(end+'T'+endTime);
 }else{
  start_at=meetingTimestamp(text(input,'start_at',16,true));
  end_at=meetingTimestamp(text(input,'end_at',16,true));
 }
 if(end_at<=start_at)throw new HttpError(422,'Meeting harus selesai setelah waktu mulai.');
 if(meeting_url){try{const u=new URL(meeting_url);if(u.protocol!=='https:'||u.username||u.password)throw Error();}catch{throw new HttpError(422,'Gunakan link meeting HTTPS yang valid.');}}
 return {title,start_at,end_at,meeting_url,notes,time_unspecified};
}

const agendaVersion='occ-room-agenda-2027-01';
const agendaReady=new WeakMap();
const bootstrapLock="SELECT setting_value FROM fleetsync.app_settings WHERE setting_key='bootstrap' FOR UPDATE";

// Existing deployments already have the meetings table. Install the field and initial requests once.
function ensureAgenda(db){
 if(!agendaReady.has(db)){
  const versionSql='SELECT setting_value FROM fleetsync.app_settings WHERE setting_key=$1';
  const ready=(async()=>{
   if(await one(db,versionSql,[agendaVersion]))return;
   await db.transaction(async tx=>{
    await tx.query(bootstrapLock);
    if(await one(tx,versionSql,[agendaVersion]))return;
    await tx.query('ALTER TABLE fleetsync.occ_meetings ADD COLUMN IF NOT EXISTS time_unspecified boolean NOT NULL DEFAULT false');
    for(const [index,day] of [6,13,20,27].entries()){
     const first=`2027-01-${String(day).padStart(2,'0')}`;
     await tx.query(`INSERT INTO fleetsync.occ_meetings(title,start_at,end_at,time_unspecified)
      SELECT $1::text,$2::timestamptz,$3::timestamptz,true
      WHERE NOT EXISTS (SELECT 1 FROM fleetsync.occ_meetings WHERE title=$1::text AND start_at=$2::timestamptz)`,[
      `Presentasi Akhir FTAP LDP Batch 1 2026 – Kloter ${index+1}`,dayStart(first),dayStart(dayAfter(first,3)),
     ]);
    }
    await tx.query('INSERT INTO fleetsync.app_settings(setting_key,setting_value) VALUES ($1,$2)',[agendaVersion,'1']);
   });
  })().catch(error=>{agendaReady.delete(db);throw error;});
  agendaReady.set(db,ready);
 }
 return agendaReady.get(db);
}

export class OccMeetings{
 constructor(db,actor){this.db=db;this.actor=actor;}

 async get(id){
  await ensureAgenda(this.db);
  const row=await one(this.db,'SELECT * FROM fleetsync.occ_meetings WHERE id=$1',[id]);
  if(!row)throw new HttpError(404,'Meeting tidak ditemukan.');
  return row;
 }

 async list(day){return this.listWindow(day,1);}

 async listWindow(day,days=7){
  date({day},'day');
  if(!Number.isInteger(days)||days<1||days>31)throw new HttpError(422,'Rentang jadwal tidak valid.');
  await ensureAgenda(this.db);
  return (await this.db.query('SELECT * FROM fleetsync.occ_meetings WHERE start_at<$1 AND end_at>$2 ORDER BY start_at,id',[dayStart(dayAfter(day,days)),dayStart(day)])).rows;
 }

 async save(input){
  const row=meetingInput(input),id=recordId(input),version=Number(text(input,'version',12)||0);
  if(!Number.isSafeInteger(version)||version<0)throw new HttpError(422,'Versi meeting tidak valid.');
  await ensureAgenda(this.db);
  return this.db.transaction(async tx=>{
   await tx.query(bootstrapLock);
   if(!row.time_unspecified){
    const conflict=await one(tx,'SELECT 1 FROM fleetsync.occ_meetings WHERE NOT time_unspecified AND start_at<$1 AND end_at>$2 AND ($3::bigint IS NULL OR id<>$3) LIMIT 1',[row.end_at,row.start_at,id]);
    if(conflict)throw new HttpError(409,'Ruang OCC sudah dijadwalkan pada waktu ini. Pilih waktu lain.');
   }
   const values=[row.title,row.start_at,row.end_at,row.meeting_url,row.notes,row.time_unspecified];
   const saved=id?await tx.query('UPDATE fleetsync.occ_meetings SET title=$1,start_at=$2,end_at=$3,meeting_url=$4,notes=$5,time_unspecified=$6,version=version+1,updated_at=now() WHERE id=$7 AND version=$8 RETURNING id',[...values,id,version]):await tx.query('INSERT INTO fleetsync.occ_meetings(title,start_at,end_at,meeting_url,notes,time_unspecified,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[...values,this.actor]);
   if(!saved.rows.length)throw new HttpError(409,'Jadwal berubah. Buka ulang sebelum menyimpan.');
   await audit(tx,this.actor,id?'update':'create','occ-meeting',saved.rows[0].id,row);
   return meetingLocal(row.start_at).slice(0,10);
  });
 }

 async remove(input){
  const id=recordId(input,'id',true),version=Number(text(input,'version',12,true));
  if(!Number.isSafeInteger(version)||version<1)throw new HttpError(422,'Versi meeting tidak valid.');
  await ensureAgenda(this.db);
  return this.db.transaction(async tx=>{
   const row=await one(tx,'DELETE FROM fleetsync.occ_meetings WHERE id=$1 AND version=$2 RETURNING *',[id,version]);
   if(!row)throw new HttpError(409,'Jadwal berubah atau sudah dihapus. Muat ulang halaman.');
   await audit(tx,this.actor,'delete','occ-meeting',id,{title:row.title,start_at:row.start_at});
   return meetingLocal(row.start_at).slice(0,10);
  });
 }
}
