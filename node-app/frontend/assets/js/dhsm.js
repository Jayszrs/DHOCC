const file=document.querySelector('.dhsm-import-panel input[type=file]');
file?.addEventListener('change',()=>{file.form.elements.filename.value=file.files[0]?.name||'';});
function chartIcon(path){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),shape=document.createElementNS(ns,'path');for(const[k,v]of Object.entries({class:'dhsm-icon',viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);shape.setAttribute('d',path);svg.append(shape);return svg;}
document.querySelector('.dhsm-trend h3')?.prepend(chartIcon('M3 18 9 12l4 3 8-11m-5 0h5v5'));
for(const link of document.querySelectorAll('a[href^="/dhsm-export"]')){
 let busy=false;
 link.addEventListener('click',async event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();if(busy)return;busy=true;
  const content=[...link.childNodes].map(node=>node.cloneNode(true));
  link.setAttribute('aria-disabled','true');link.setAttribute('aria-busy','true');link.textContent='Menyiapkan Excel…';
  let feedback=document.querySelector('.dhsm-download-feedback');
  if(!feedback){feedback=document.createElement('p');feedback.className='dhsm-download-feedback';}
  (link.closest('.dhsm-section-heading')||document.querySelector('.dhsm-page-heading'))?.after(feedback);
  feedback.hidden=false;feedback.setAttribute('role','status');feedback.dataset.state='loading';feedback.textContent='Menyiapkan file Excel sesuai filter yang dipilih…';
  try{
   const response=await fetch(link.href,{signal:AbortSignal.timeout(60000),cache:'no-store'});
   if(response.redirected&&new URL(response.url).pathname==='/login')throw new Error('Sesi sudah berakhir. Masuk kembali, lalu ekspor ulang laporannya.');
   if(!response.ok)throw new Error('Ekspor belum berhasil. Muat ulang dashboard lalu coba lagi.');
   if(!response.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))throw new Error('Server belum mengirim file Excel. Muat ulang dashboard lalu ekspor kembali.');
   const bytes=new Uint8Array(await response.arrayBuffer()),size=Number(response.headers.get('content-length'));
   // A complete workbook has both the ZIP local header and the end-of-central-directory record.
   if(bytes.length<22||bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4||new DataView(bytes.buffer).getUint32(bytes.length-22,true)!==0x06054b50||(size&&!response.headers.get('content-encoding')&&size!==bytes.length))throw new Error('Unduhan Excel belum lengkap. Silakan coba ekspor lagi; file yang belum lengkap tidak disimpan.');
   const filename=response.headers.get('content-disposition')?.match(/filename="?([^";]+\.xlsx)"?/i)?.[1]||'DHSM.xlsx';
   const blob=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),download=document.createElement('a');
   download.href=blob;download.download=filename;download.hidden=true;document.body.append(download);download.click();download.remove();setTimeout(()=>URL.revokeObjectURL(blob),30000);
   feedback.dataset.state='success';feedback.textContent=`Unduhan siap: ${filename}. Buka file terbaru dari folder Downloads.`;
  }catch(error){feedback.setAttribute('role','alert');feedback.dataset.state='error';feedback.textContent=error.name==='TimeoutError'?'Unduhan belum selesai. Periksa koneksi lalu coba ekspor kembali.':error.message||'Unduhan gagal. Silakan coba lagi.';}
  finally{busy=false;link.removeAttribute('aria-disabled');link.removeAttribute('aria-busy');link.replaceChildren(...content);}
 });
}
// The report and links remain usable without JavaScript. Fullscreen is an optional inspection view.
for(const panel of document.querySelectorAll('.dhsm-pareto,.dhsm-trend')){
 const heading=panel.querySelector('.dhsm-section-heading,figcaption'),button=document.createElement('button');
 const expandIcon=chartIcon('M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6'),name=panel.querySelector('h2,h3')?.textContent||'grafik';
 const label=value=>{button.replaceChildren(expandIcon.cloneNode(true),document.createTextNode(value));button.setAttribute('aria-label',value+' '+name);};
 button.type='button';button.className='dhsm-expand';label('Perbesar');
 heading?.append(button);
 button.addEventListener('click',async()=>{
  if(document.fullscreenElement===panel){await document.exitFullscreen();return;}
  if(panel.classList.contains('dhsm-expanded')){panel.classList.remove('dhsm-expanded');label('Perbesar');return;}
  try{await panel.requestFullscreen();}catch{panel.classList.add('dhsm-expanded');label('Tutup tampilan besar');}
 });
 document.addEventListener('fullscreenchange',()=>label(document.fullscreenElement===panel?'Tutup tampilan besar':'Perbesar'));
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){panel.classList.remove('dhsm-expanded');if(!document.fullscreenElement)label('Perbesar');}});
}
