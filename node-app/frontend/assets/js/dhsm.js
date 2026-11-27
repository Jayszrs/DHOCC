const file=document.querySelector('.dhsm-import-panel input[type=file]');
file?.addEventListener('change',()=>{file.form.elements.filename.value=file.files[0]?.name||'';});
// The report and links remain usable without JavaScript. Fullscreen is an optional inspection view.
for(const panel of document.querySelectorAll('.dhsm-pareto,.dhsm-trend')){
 const heading=panel.querySelector('.dhsm-section-heading,figcaption'),button=document.createElement('button');
 button.type='button';button.className='dhsm-expand';button.textContent='Perbesar';button.setAttribute('aria-label','Perbesar '+(panel.querySelector('h2,h3')?.textContent||'grafik'));
 heading?.append(button);
 button.addEventListener('click',async()=>{
  if(document.fullscreenElement===panel){await document.exitFullscreen();return;}
  if(panel.classList.contains('dhsm-expanded')){panel.classList.remove('dhsm-expanded');button.textContent='Perbesar';return;}
  try{await panel.requestFullscreen();}catch{panel.classList.add('dhsm-expanded');button.textContent='Tutup tampilan besar';}
 });
 document.addEventListener('fullscreenchange',()=>{button.textContent=document.fullscreenElement===panel?'Tutup tampilan besar':'Perbesar';});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){panel.classList.remove('dhsm-expanded');if(!document.fullscreenElement)button.textContent='Perbesar';}});
}
