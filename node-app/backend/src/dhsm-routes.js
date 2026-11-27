import {DhsmRepository,dhsmFilters,dhsmNumber,dhsmPercent} from './dhsm.js';
import {canEditData} from './auth.js';
import {HttpError,text} from './validation.js';
import {reportWorkbook} from './report-workbook.js';

export function dhsmRoutes(app,view,url,upload){
 const editor=req=>{if(!canEditData(req.user))throw new HttpError(403,'Akun ini memiliki akses lihat. Impor DHSM memerlukan akses edit data.');};
 const repo=req=>new DhsmRepository(req.db,req.user);
 const importView=async(req,res,errorMessage='')=>view(req,res,'dhsm-import',{label:'Impor laporan DHSM',dhsmImports:await repo(req).imports(),errorMessage,dhsmNumber});
 app.get('/dhsm-dashboard',async(req,res)=>{
  const filters=dhsmFilters(req.query),data=await repo(req).dashboard(filters),page=Number(text(req.query,'p',8)||1);
  if(!Number.isSafeInteger(page)||page<1)throw new HttpError(422,'Halaman tiket tidak valid.');
  const pages=Math.max(1,Math.ceil(data.rows.length/50)),currentPage=Math.min(page,pages);
  return view(req,res,'dhsm',{label:'Dashboard DHSM',dhsm:{...data,tableRows:data.rows.slice((currentPage-1)*50,currentPage*50),page:currentPage,pages},dhsmFilters:filters,dhsmNumber,dhsmPercent,dhsmLink:changes=>url('dhsm-dashboard',{...filters,...changes})});
 });
 app.get('/dhsm-import',async(req,res)=>{editor(req);return importView(req,res);});
 app.post('/dhsm-import',(req,_res,next)=>{editor(req);next();},upload,async(req,res)=>{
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
  const filters=dhsmFilters(req.query),{rows,summary,selectedImport}=await repo(req).dashboard(filters);
  const description=`Tanggal tiket: ${filters.from||'awal data'} — ${filters.to||'akhir data'} · ${selectedImport?.filename||'Status dari laporan terbaru per tiket'} · ${summary.total} tiket`;
  const headers=['Ticket','Created Date','Created','Priority','Title','Site','Category','Requester','Group','Engineer','Status','SLA','Aging'];
  const fields=['ticket','created_date','created','priority','title','site','category','requester','group','engineer','status','sla','aging'];
  const bytes=reportWorkbook([
   {name:'Incidents Management',title:'Laporan tiket DHSM',note:description,rows:[headers,...rows.map(r=>fields.map(k=>r[k]||''))],widths:[22,18,22,12,58,12,26,28,32,28,18,18,16]},
   {name:'Pareto Analysis',title:'Pareto gangguan DHSM',note:description,rows:[['Incident Title','Count','Cumulative','Cumulative %'],...summary.issues.map(r=>[r.label,r.count,r.cumulative,r.percent/100])],percentColumns:[3],widths:[62,18,18,22]},
   {name:'Ringkasan',title:'Ringkasan DHSM',note:description,rows:[['Indikator','Nilai'],['Total tiket',summary.total],['Tiket terbuka',summary.open],['Closed + Resolved',summary.closed],['SLA Met',summary.met],['SLA Breached',summary.breached],['SLA dinilai (Met + Breached)',summary.assessed],['SLA terpenuhi (%)',summary.sla===null?'Belum dinilai':Math.round(summary.sla*100)/100],['Catatan','Aging adalah usia tiket pada ekspor; bukan waktu penyelesaian.']]},
  ]);
  // Send an XLSX byte stream directly, with a complete length and no cache/edge transformations.
  const filename=`DHSM_${filters.from||summary.coverage.from||'awal'}_${filters.to||summary.coverage.to||'akhir'}.xlsx`;
  res.attachment(filename).set({'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':String(bytes.length),'Cache-Control':'no-store, no-transform'}).end(bytes);
 });
}
