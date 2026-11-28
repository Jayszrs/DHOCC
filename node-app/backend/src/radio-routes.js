import multer from 'multer';
import path from 'node:path';
import {canEditData} from './auth.js';
import {readSpreadsheetTables,xlsx,csv} from './spreadsheet.js';
import {normalizeRecord,HEADERS,exportMatrix} from './radio-data.js';
const files=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1,fields:4,fieldSize:4096}}).single('file');
const allowed=new Set(['.wav','.mp3','.m4a','.ogg','.webm','.flac']);
function fail(res,status,error){return res.status(status).json({error});}
function editable(req,res,next){if(!canEditData(req.user))return fail(res,403,'Akun hanya memiliki akses lihat data.');next();}
function upload(req,res,next){files(req,res,error=>error?fail(res,422,'File terlalu besar atau tidak valid (maksimal 10 MB).'):next());}
function csrf(req,res,next){try{req.auth.csrf(req);next();}catch{fail(res,403,'Sesi tidak valid. Muat ulang halaman.');}}
export function radioRoutes(app,view,url){
 app.get('/radio',(req,res)=>view(req,res,'radio',{label:'Radio Operations',radioConfigured:Boolean(process.env.RADIO_STT_URL&&process.env.RADIO_STT_TOKEN)}));
 app.post('/radio/parse',editable,upload,csrf,(req,res)=>{
  try{if(!req.file)return fail(res,422,'Pilih file terlebih dahulu.');
   const ext=path.extname(req.file.originalname).slice(1).toLowerCase();if(!['csv','xlsx'].includes(ext))return fail(res,422,'Gunakan XLSX atau CSV.');
   const parsed=readSpreadsheetTables(req.file.buffer,ext);const rows=parsed.rows.filter(r=>r.some(v=>String(v??'').trim()));if(rows.length<2||rows.length>1001)return fail(res,422,'File harus berisi header dan 1–1.000 baris.');
   if(rows.some(r=>r.length>100||r.some(v=>String(v??'').length>1000)))return fail(res,422,'Maksimal 100 kolom dan 1.000 karakter per sel.');
   res.json({headers:rows[0].map(v=>String(v??'')),rows:rows.slice(1).map(r=>Array.from({length:rows[0].length},(_,i)=>String(r[i]??'')))});
  }catch(error){fail(res,422,error.status?error.message:'File tidak dapat dibaca.');}
 });
 app.get('/radio/template',(req,res)=>{res.attachment('radio-template.xlsx').type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(xlsx([HEADERS],{name:'Radio'})));});
 app.post('/radio/export',csrf,(req,res)=>{
  try{const format=req.body.format;if(!['xlsx','csv'].includes(format)||!Array.isArray(req.body.rows)||req.body.rows.length>1000)return fail(res,422,'Format atau jumlah data tidak valid.');
   const matrix=exportMatrix(req.body.rows);res.attachment('radio-production.'+format).type(format==='csv'?'text/csv':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(format==='csv'?csv(matrix):Buffer.from(xlsx(matrix,{name:'Production'})));
  }catch{fail(res,422,'Data export tidak valid.');}
 });
 app.post('/radio/transcribe',editable,upload,csrf,async(req,res)=>{
  if(!req.file||!allowed.has(path.extname(req.file.originalname).toLowerCase()))return fail(res,422,'Format audio tidak didukung.');
  if(!process.env.RADIO_STT_URL||!process.env.RADIO_STT_TOKEN)return fail(res,503,'Provider transkripsi belum dikonfigurasi. Putar audio dan isi transkrip manual.');
  try{const endpoint=new URL(process.env.RADIO_STT_URL);if(endpoint.protocol!=='https:')throw Error('HTTPS required');
   const form=new FormData();form.append('file',new Blob([req.file.buffer],{type:req.file.mimetype}),req.file.originalname);form.append('language','id');
   const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+process.env.RADIO_STT_TOKEN},body:form,signal:AbortSignal.timeout(60000),redirect:'error'});
   if(!response.ok)throw Error('provider error');const result=await response.json();if(typeof result.text!=='string'||result.text.length>10000)throw Error('invalid response');res.json({text:result.text});
  }catch{fail(res,502,'Transkripsi gagal. Periksa konfigurasi provider atau gunakan input manual.');}
 });
}
