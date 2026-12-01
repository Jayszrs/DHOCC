import {DHSM_TICKET_GROUPS,DhsmRepository,dhsmFilters,dhsmNumber,dhsmPercent,groupDhsmTickets,summarizeDhsm} from './dhsm.js';
import {canManageDhsm} from './auth.js';
import {HttpError,choice,text} from './validation.js';
import {dhsmWorkbook} from './dhsm-export.js';

const ticketGroups=['',...Object.keys(DHSM_TICKET_GROUPS)];

export function dhsmRoutes(app,view,url,upload){
 const requireManager=req=>{
  if(!canManageDhsm(req.user))throw new HttpError(403,'Impor dan laporan per unggahan DHSM hanya tersedia untuk akun pemilik.');
 };
 const reportFilters=req=>{
  const filters=dhsmFilters(req.query);
  if(filters.report)requireManager(req);
  return filters;
 };
 const repo=req=>new DhsmRepository(req.db,req.user);
 const importView=async(req,res,errorMessage='')=>view(req,res,'dhsm-import',{label:'Impor laporan DHSM',dhsmImports:await repo(req).imports(),errorMessage,dhsmNumber});
 app.get('/dhsm-dashboard',async(req,res)=>{
  const filters=reportFilters(req),ticketGroup=choice(req.query,'tickets',ticketGroups,''),page=Number(text(req.query,'p',8)||1);
  if(!Number.isSafeInteger(page)||page<1)throw new HttpError(422,'Halaman tiket tidak valid.');
  const data=await repo(req).dashboard(filters),matches=DHSM_TICKET_GROUPS[ticketGroup]?.matches;
  const rows=matches?data.rows.filter(matches):data.rows;
  const pages=Math.max(1,Math.ceil(rows.length/50)),currentPage=Math.min(page,pages);
  return view(req,res,'dhsm',{
   label:'Dashboard DHSM',dhsmFilters:filters,dhsmNumber,dhsmPercent,dhsmTicketGroups:DHSM_TICKET_GROUPS,
   dhsm:{...data,ticketGroup,ticketTotal:rows.length,ticketSites:matches?groupDhsmTickets(rows,'site'):data.summary.sites,
    tableRows:rows.slice((currentPage-1)*50,currentPage*50),page:currentPage,pages},
   dhsmLink:changes=>url('dhsm-dashboard',{...filters,...changes}),
  });
 });
 app.get('/dhsm-import',async(req,res)=>{requireManager(req);return importView(req,res);});
 app.post('/dhsm-import',(req,_res,next)=>{requireManager(req);next();},upload,async(req,res)=>{
  req.auth.csrf(req);let temporary='';
  try{
   let file=req.files?.spreadsheet?.[0],filename=file?.originalname||text(req.body,'filename',180)||'Laporan DHSM.xlsx';
   if(req.body.spreadsheet_ticket){const item=await req.db.transaction(tx=>req.storage.consume(tx,req.user,text(req.body,'spreadsheet_ticket',64,true),'spreadsheet'));temporary=item.temporaryPath;file={buffer:item.bytes};if(item.extension!=='xlsx')throw new HttpError(422,'Pilih file Excel .xlsx hasil ekspor DHSM.');}
   if(!file)throw new HttpError(422,'Pilih laporan Excel DHSM maksimal 10 MB.');
   const result=await repo(req).import(file.buffer,{filename,reportDate:text(req.body,'report_date',10)});
   if(temporary){await req.storage.remove(temporary).catch(()=>{});temporary='';}
   await req.auth.flash(req,result.already?'File ini sudah diimpor. Tiket tidak digandakan.':`${dhsmNumber(result.ticket_count)} tiket berhasil diimpor: ${dhsmNumber(result.added)} tiket baru, ${dhsmNumber(result.overlap)} tiket sudah memiliki riwayat.`);
   return res.redirect(303,url('dhsm-dashboard',{report:result.id}));
  }catch(error){if(!error.status)throw error;res.status(error.status);return importView(req,res,error.message);}
  finally{if(temporary)await req.storage.remove(temporary).catch(()=>{});}
 });
 app.get('/dhsm-export',async(req,res)=>{
  const filters=reportFilters(req),ticketGroup=choice(req.query,'tickets',ticketGroups,'');
  const data=await repo(req).dashboard(filters),matches=DHSM_TICKET_GROUPS[ticketGroup]?.matches;
  const rows=matches?data.rows.filter(matches):data.rows,summary=matches?summarizeDhsm(rows):data.summary;
  const {selectedImport}=data;
  const bytes=dhsmWorkbook({rows,summary,selectedImport},filters);
  // Send an XLSX byte stream directly, with a complete length and no cache/edge transformations.
  const scope=matches?`${ticketGroup}_`:'';
  const filename=`DHSM_${scope}${filters.from||summary.coverage.from||'awal'}_${filters.to||summary.coverage.to||'akhir'}.xlsx`;
  res.attachment(filename).set({'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':String(bytes.length),'Cache-Control':'no-store, no-transform'}).end(bytes);
 });
}
