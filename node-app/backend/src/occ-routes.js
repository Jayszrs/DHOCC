import {OccRepository,occFilters,blankOccAsset,OCC_ITEMS,OCC_CCTV_SITES,OCC_STATUSES,OCC_CCTV_STATUSES,OCC_ASSET_AVAILABILITY,OCC_CONDITIONS,OCC_SOURCE_URL,occStatusSummary,occStatusTone} from './occ.js';
import {canEditData} from './auth.js';
import {HttpError,choice,text,date,recordId} from './validation.js';
import {OccMeetings,meetingDateLabel,meetingDays,meetingLocal,meetingMonth,meetingTime} from './occ-meetings.js';
import {occPhotos,occPhotoManifest} from './occ-photos.js';
import {randomBytes} from 'node:crypto';
import multer from 'multer';
import {reportWorkbook} from './report-workbook.js';
import {CctvRepository,cctvFilters,cctvPercent,CCTV_SITES,CCTV_SOURCE_URL} from './cctv.js';
import {OccTeam,TEAM_STATUSES} from './occ-team.js';

const labels={'occ-dashboard':'Dashboard OCC JHO','occ-cctv':'CCTV Availability','occ-availability':'Inventory Availability','occ-assets':'Inventory OCC'};
const defaults={OCC_ITEMS,OCC_CCTV_SITES,occStatuses:OCC_STATUSES,occCctvStatuses:OCC_CCTV_STATUSES,occAssetAvailability:OCC_ASSET_AVAILABILITY,occConditions:OCC_CONDITIONS,occSourceUrl:OCC_SOURCE_URL,occStatusSummary,occStatusTone};
const requireEditor=req=>{if(!canEditData(req.user))throw new HttpError(403,'Akun ini hanya dapat melihat inventory OCC. Hubungi administrator untuk perubahan.');};
const currentDay=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
const agendaUrl=(url,day)=>url('occ-dashboard',{meeting_date:day,meeting_month:day.slice(0,7)})+'#occ-agenda';
const publicMeetings=(rows,user)=>user?rows:rows.map(({meeting_url,notes,...meeting})=>({...meeting,hasMeetingLink:Boolean(meeting_url)}));

async function roomAgenda(repo,query,day){
 const selected=text(query,'meeting_month',7);
 let month=meetingMonth(selected||day.slice(0,7));
 let meetings=await repo.listWindow(month.first,month.days);
 if(!selected&&!query.meeting_date&&!meetings.length){
  const next=meetingMonth(month.id,1),upcoming=await repo.listWindow(next.first,next.days);
  if(upcoming.length){month=next;meetings=upcoming;}
 }
 return {month,meetings,previous:meetingMonth(month.id,-1),next:meetingMonth(month.id,1)};
}
const formKind=input=>choice(input,'kind',['asset','cctv','availability'],'asset');
const formLabel=kind=>kind==='asset'?'Form Inventory OCC':kind==='cctv'?'Pengecekan CCTV':'Pengecekan Inventory';
const assetUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:20,fields:40,fieldSize:30000}}).fields([{name:'occ_photo',maxCount:20}]);
function photoSelection(input){
 let tickets,removed;
 try{tickets=JSON.parse(text(input,'photo_tickets',12000)||'[]');removed=JSON.parse(text(input,'remove_photos',4000)||'[]');}
 catch{throw new HttpError(422,'Pilihan foto tidak valid. Pilih ulang foto.');}
 if(!Array.isArray(tickets)||tickets.length>20||tickets.some(ticket=>!ticket||!(/^[a-f0-9]{64}$/).test(ticket.id)||typeof ticket.name!=='string'||ticket.name.length>200)||new Set(tickets.map(ticket=>ticket.id)).size!==tickets.length)throw new HttpError(422,'Referensi foto tidak valid. Pilih ulang foto.');
 if(!Array.isArray(removed)||removed.some(id=>typeof id!=='string'||!(/^[a-f0-9]{24}$/).test(id)))throw new HttpError(422,'Pilihan foto yang dihapus tidak valid.');
 return{tickets,removed};
}
export function occRoutes(app,view,url,upload){
 app.get('/occ-team-photo',async(req,res)=>{const person=await new OccTeam(req.db,req.user.id).get(text(req.query,'nik',60,true));if(!person.photo_path)throw new HttpError(404,'Foto profil belum diunggah.');const photo=person.photo_path;res.type(photo.endsWith('.webp')?'image/webp':photo.endsWith('.png')?'image/png':'image/jpeg').send(await req.storage.get(photo));});
 app.get('/occ-team-form',async(req,res)=>{requireEditor(req);const row=await new OccTeam(req.db,req.user.id).get(text(req.query,'nik',60,true));return view(req,res,'occ-team-form',{label:'Profil tim OCC',occPage:'occ-dashboard',row,teamStatuses:TEAM_STATUSES});});
 app.post('/occ-team-save',(req,_res,next)=>{requireEditor(req);next();},upload||((_req,_res,next)=>next()),async(req,res)=>{
  req.auth.csrf(req);let newPhoto='',temporary='';const repo=new OccTeam(req.db,req.user.id);try{let file=req.files?.profile_photo?.[0];if(req.body.profile_photo_ticket){const item=await req.db.transaction(tx=>req.storage.consume(tx,req.user,text(req.body,'profile_photo_ticket',64,true),'profile_photo'));temporary=item.temporaryPath;file={buffer:item.bytes};}let photo;if(file){photo=await req.storage.image(file.buffer,{avatar:true});newPhoto=photo;}else if(text(req.body,'remove_profile_photo',1)==='1')photo='';const nik=await repo.save(req.body,photo);newPhoto='';await req.auth.flash(req,'Profil tim OCC berhasil disimpan.');res.redirect(303,url('occ-dashboard')+'#occ-team');}catch(error){if(newPhoto)await req.storage.remove(newPhoto);if(!error.status)throw error;const row=await repo.get(text(req.body,'nik',60,true));res.status(error.status);return view(req,res,'occ-team-form',{label:'Periksa profil tim',occPage:'occ-dashboard',row:{...row,bio:text(req.body,'bio',2000),work_status:text(req.body,'work_status',80)},teamStatuses:TEAM_STATUSES,errorMessage:error.message});}finally{if(temporary)await req.storage.remove(temporary).catch(()=>{});}
 });
 app.get('/occ-documentation',async(req,res)=>{const asset=await new OccRepository(req.db).asset(text(req.query,'id',80,true));return view(req,res,'occ-documentation',{...defaults,label:'Dokumentasi OCC',occPage:'occ-assets',occAsset:asset,occPictures:await occPhotos(req.db,asset)});});
 app.get('/occ-photo',async(req,res)=>{const asset=await new OccRepository(req.db,req.user.id).asset(text(req.query,'id',80,true)),pictures=await occPhotos(req.db,asset),index=Number(text(req.query,'index',4)||0);if(!Number.isSafeInteger(index)||index<0||!pictures[index])throw new HttpError(404,'Foto dokumentasi belum tersedia.');const photo=pictures[index];res.type(photo.mime||'image/webp').send(await req.storage.get(photo.path));});
 app.get('/occ-meeting-form',async(req,res)=>{
  requireEditor(req);
  const id=recordId(req.query),day=date(req.query,'day',false)||currentDay();
  let row={start_date:day,end_date:'',version:0};
  if(id){
   const meeting=await new OccMeetings(req.db,req.user.id).get(id);
   const [start_date,end_date]=meetingDays(meeting);
   row={...meeting,start_date,end_date,start_time:meeting.time_unspecified?'':meetingLocal(meeting.start_at).slice(11),end_time:meeting.time_unspecified?'':meetingLocal(meeting.end_at).slice(11)};
  }
  return view(req,res,'occ-meeting',{label:id?'Edit jadwal OCC':'Tambah jadwal OCC',occPage:'occ-dashboard',row,backUrl:agendaUrl(url,row.start_date)});
 });
 app.post('/occ-meeting-save',async(req,res)=>{
  requireEditor(req);req.auth.csrf(req);
  try{
   const day=await new OccMeetings(req.db,req.user.id).save(req.body);
   await req.auth.flash(req,'Jadwal ruang OCC berhasil disimpan.');
   return res.redirect(303,agendaUrl(url,day));
  }catch(error){
   if(!error.status)throw error;
   const keys=['id','version','title','start_date','end_date','start_time','end_time','meeting_url','notes'];
   const row=Object.fromEntries(keys.map(key=>[key,typeof req.body[key]==='string'?req.body[key]:'']));
   if(!Object.hasOwn(req.body,'start_date')){
    const start=String(req.body.start_at||''),end=String(req.body.end_at||'');
    [row.start_date,row.start_time]=start.split('T');
    [row.end_date,row.end_time]=end.split('T');
   }
   return view(req,res.status(error.status),'occ-meeting',{label:'Periksa jadwal OCC',occPage:'occ-dashboard',row,backUrl:agendaUrl(url,currentDay()),errorMessage:error.message});
  }
 });
 app.post('/occ-meeting-delete',async(req,res)=>{
  requireEditor(req);req.auth.csrf(req);
  const day=await new OccMeetings(req.db,req.user.id).remove(req.body);
  await req.auth.flash(req,'Jadwal ruang OCC berhasil dihapus.');
  res.redirect(303,agendaUrl(url,day));
 });
 app.get('/occ-export',async(req,res)=>{const filters=occFilters(req.query),data=await new OccRepository(req.db).data(filters),kind=choice(req.query,'kind',['assets','cctv','availability'],'assets');const assets=kind==='assets',keys=kind==='cctv'?OCC_CCTV_SITES:OCC_ITEMS,checks=kind==='cctv'?data.cctv:data.availability;const rows=assets?[['Kategori','Aset','Kode setup','Qty','Brand','Model','Penempatan','Ketersediaan','Kondisi','Spesifikasi','Perangkat terkait','Catatan'],...data.assets.map(a=>[a.category,a.name,a.asset_code,a.qty,a.brand,a.model,a.placement,a.availability,a.condition,a.specifications,a.related_device,a.notes])]:[['Tanggal',...keys,'Catatan'],...checks.map(r=>[r.work_date,...keys.map(k=>r.statuses[k]||'Not Checked'),r.notes])];res.attachment('DHOCC_OCC_'+kind+'.xlsx').type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(reportWorkbook([{name:assets?'Inventory OCC':kind==='cctv'?'CCTV Availability':'Inventory Availability',title:'DHOCC · '+(assets?'Inventory OCC':kind==='cctv'?'CCTV Availability':'Inventory Availability'),subtitle:`OCC Jakarta Head Office · ${filters.work_date||[filters.from||'Awal data',filters.to||'Akhir data'].join(' s.d. ')} · ${rows.length-1} baris`,note:'Sumber: tiga tab spreadsheet OCC. Seluruh hasil filter diekspor; data asli tidak diubah.',rows}]));});
 for(const page of Object.keys(labels))app.get('/'+page,async(req,res)=>{
  const filters=occFilters(req.query),data=await new OccRepository(req.db).data(filters);
  const cctvData=['occ-dashboard','occ-availability'].includes(page)?await new CctvRepository(req.db).data(cctvFilters({to:filters.work_date||currentDay()})):null;
  const dash=page==='occ-dashboard',team=dash?await new OccTeam(req.db).all():[];
  const meetingDay=dash?date(req.query,'meeting_date',false)||currentDay():'';
  const meetingsRepo=new OccMeetings(req.db);
  const agenda=dash?await roomAgenda(meetingsRepo,req.query,meetingDay):null;
  if(agenda)agenda.meetings=publicMeetings(agenda.meetings,req.user);
  const schedule=dash?await meetingsRepo.listWindow(meetingDay):[];
  const roomRequests=schedule.filter(meeting=>{
   if(!meeting.time_unspecified)return false;
   const [first,last]=meetingDays(meeting);
   return first<=meetingDay&&meetingDay<=last;
  }).length;
  const timed=schedule.filter(meeting=>!meeting.time_unspecified);
  const sceneMeetings=publicMeetings(timed,req.user),meetingPreview=dash?recordId(req.query,'meeting_preview'):null;
  const manifest=await occPhotoManifest(req.db);
  for(const asset of data.assets)asset.photo_count=(await occPhotos(req.db,asset,manifest)).length;
  const occTeam=team.map(({photo_path,own_photo,nik,...person})=>({
    ...person,nik:req.user?nik:'',
    photo:req.user&&photo_path?url('occ-team-photo',{nik,v:person.version}):'',
    href:canEditData(req.user)?url('occ-team-form',{nik}):req.user?'':url('login'),
  }));
  const occAllAssets=req.user?data.allAssets:data.allAssets.map(({photo_url,photo_label,photos,...asset})=>asset);
  return view(req,res,'occ',{...defaults,cctvData,cctvPercent,CCTV_SITES,cctvSourceUrl:CCTV_SOURCE_URL,label:labels[page],occPage:page,occFilters:filters,occAssets:data.assets,occAllAssets,occCctv:data.cctv,occAvailability:data.availability,occSelectedCctv:data.selectedCctv,occSelectedInventory:data.selectedInventory,occSummary:data.summary,agenda,sceneMeetings,meetingDay,meetingDateLabel,meetingDays,meetingTime,meetingPreview,roomRequests,occTeam});
 });
 app.get('/occ-form',async(req,res)=>{
  requireEditor(req);const repo=new OccRepository(req.db,req.user.id),kind=formKind(req.query);let row;
  if(kind==='asset'){const id=text(req.query,'id',80);row=id?await repo.asset(id):blankOccAsset();}
  else{const day=date(req.query,'work_date',false)||currentDay();row=await repo.check(kind,day)||{work_date:day,version:0,notes:'',statuses:Object.fromEntries((kind==='cctv'?OCC_CCTV_SITES:OCC_ITEMS).map(key=>[key,'Not Checked']))};}
  return view(req,res,'occ-form',{...defaults,label:formLabel(kind),occPage:'occ-form',occKind:kind,row,occAssets:(await repo.data()).allAssets,occPictures:kind==='asset'?await occPhotos(req.db,row):[],photoTickets:[]});
 });
 app.post('/occ-save',(req,_res,next)=>{requireEditor(req);next();},assetUpload,async(req,res)=>{
  requireEditor(req);req.auth.csrf(req);const kind=formKind(req.body),repo=new OccRepository(req.db,req.user.id);
  const created=[],temporary=[],deleted=[];
  let committed=false;
  try{
   if(kind==='asset'){
    const selection=photoSelection(req.body),files=req.files?.occ_photo||[];
    if(files.length+selection.tickets.length>20)throw new HttpError(422,'Maksimal 20 foto baru sekali simpan. Tambahkan foto berikutnya melalui Edit.');
    await repo.saveAsset(req.body,{savePhotos:async(tx,previous)=>{
     if(selection.removed.some(id=>!previous.some(photo=>photo.id===id)))throw new HttpError(422,'Foto yang akan dihapus tidak ditemukan pada aset ini.');
     const pictures=previous.filter(photo=>!selection.removed.includes(photo.id));
     deleted.push(...previous.filter(photo=>selection.removed.includes(photo.id)).map(photo=>photo.path));
     for(const ticket of selection.tickets){
      const item=await req.storage.consume(tx,req.user,ticket.id,'occ_photo');
      temporary.push(item.temporaryPath);
      files.push({buffer:item.bytes,originalname:ticket.name});
     }
     for(const file of files){
      const path=await req.storage.image(file.buffer);
      created.push(path);
      const mime=path.endsWith('.webp')?'image/webp':path.endsWith('.png')?'image/png':'image/jpeg';
      pictures.push({id:randomBytes(12).toString('hex'),path,mime,name:String(file.originalname||'Foto OCC').slice(0,200)});
     }
     return pictures;
    }});
    committed=true;
    await Promise.allSettled([...temporary,...deleted].map(path=>req.storage.remove(path)));
    await req.auth.flash(req,'Inventory OCC dan foto dokumentasi berhasil disimpan.');return res.redirect(303,url('occ-assets'));
   }
   const day=await repo.saveCheck(kind,req.body);await req.auth.flash(req,'Pengecekan OCC berhasil disimpan.');return res.redirect(303,url(kind==='cctv'?'occ-cctv':'occ-availability',{work_date:day}));
  }catch(error){
   if(!committed)await Promise.allSettled(created.map(path=>req.storage.remove(path)));
   if(!error.status)throw error;res.status(error.status);
   const safe=Object.fromEntries(Object.entries(req.body).filter(([,v])=>typeof v==='string'||typeof v==='number'));
   const row=kind==='asset'?{...blankOccAsset(),...safe}:{...safe,statuses:Object.fromEntries((kind==='cctv'?OCC_CCTV_SITES:OCC_ITEMS).map((key,index)=>[key,safe['status_'+index]||'Not Checked']))};
   const current=kind==='asset'&&row.id?await repo.asset(row.id).catch(()=>null):null;
   let photoTickets=[];try{photoTickets=photoSelection(req.body).tickets;}catch{}
   return view(req,res,'occ-form',{...defaults,label:formLabel(kind),occPage:'occ-form',occKind:kind,row,occAssets:(await repo.data()).allAssets,occPictures:current?await occPhotos(req.db,current):[],photoTickets,errorMessage:error.message+(req.files?.occ_photo?.length?' Foto baru belum tersimpan. Pilih ulang foto sebelum mencoba lagi.':'')});
  }
 });
}
