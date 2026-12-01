import { HEADERS, RADIO_SITES, REQUIRED_FIELDS, SAMPLE_ROWS, extractProductionFields, importTime, liveProductionRecord, matchesAudioReference, normalizeRecord, radioAudioReference, recordKey } from './radio-record.js';
import { esc, icon, liveResults, screens, topLevel } from './radio-view.js';
import { createLiveMonitor } from './radio-monitor.js';
import { createLiveSpeech } from './radio-speech.js';
import { createRadioVocabulary } from './radio-vocabulary.js';
import { createFileTranscriber } from './radio-file-stt.js';
import {createHourlyRecorder,nextHour} from './radio-hourly.js';

const root = document.querySelector('#radio-workspace');
const content = root.querySelector('#radio-content');
const dialog = root.querySelector('#radio-dialog');
const nav = root.querySelector('#radio-nav');
const defaultSite = RADIO_SITES[0];
const monitor = createLiveMonitor(root, {
  icon,
  pauseRecordings: () => content.querySelectorAll('[data-playback] audio').forEach(audio => audio.pause()),
  onInputStart: (track,mode) => {
    if(!s.canEdit)return;
    if(mode==='hourly'){
      try{
        hourly.start(track,{site:s.live.site||defaultSite,shift:s.live.shift||'1',channel:s.live.channel||'Receiver lokal',language:s.settings.language});
        s.liveSpeech={tone:'warning',label:'Merekam per jam',message:'Audio dikumpulkan dahulu. Transkripsi dimulai saat pergantian jam.',interim:'',offerInstall:false};
        renderLiveSpeech();
      }catch(error){hourlyMessage=error.message;renderHourly();}
    }else void speech.start(track,s.settings.language);
  },
  onInputStop: () => { if (s.canEdit){hourly.stop();speech.stop();} },
});
const mobileMenu = root.querySelector('[data-drawer="open"]');
const mobileLayout = matchMedia('(max-width: 760px)');
const day = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Jakarta', year:'numeric', month:'2-digit', day:'2-digit' });
const clock = new Intl.DateTimeFormat('id-ID', { timeZone:'Asia/Jakarta', hour:'2-digit', minute:'2-digit',second:'2-digit', hourCycle:'h23' });
const dateNow = () => day.format(new Date());
const timeNow = () => clock.format(new Date()).replaceAll('.', ':');
const newFilters = () => ({ date:'', site:'', shift:'', status:'', material:'', search:'' });
const newMetadata = () => ({ date:dateNow(), site:defaultSite, shift:'1', channel:'CH 01 / Hauling' });
const newSettings = () => ({ format:'xlsx', language:'id', auto:true });
const newExport = () => ({ date:'', site:'', shift:'', format:'xlsx', auto:true });
const newSource = () => ({ name:'', type:'DMR / Motorola', method:'Recording server', endpoint:'', channel:'' });
const aliases = {
  Unit:['unit','unitid','kodealat','truck'], EXC:['exc','excid','excavator'], Load:['load','loadcount','ritase'],
  Material:['material','materialtype'], Time:['time','recordtime','timestamp','waktu','jam'],
  Valid:['valid','validation','status'], Notifikasi:['notifikasi','notification'],
};
const audioExt = /\.(wav|mp3|m4a|ogg|webm|flac)$/i;
const $ = selector => content.querySelector(selector);
const value = name => $('[name="' + name + '"]')?.value.trim() || '';
const fields = () => Object.fromEntries(REQUIRED_FIELDS.map(name => [name,value(name)]));
const byId = id => s.rows.find(row => row.id === Number(id));
const fromArray = row => Object.fromEntries(HEADERS.map((field,i) => [field,row[i]]));
let serial = 0;
let foreground;
let autoQueue = Promise.resolve();
const s = {
  page:'dashboard', canEdit:root.dataset.edit === 'true', provider:root.dataset.provider === 'true', user:root.dataset.user,
  uploadLimit:Number(root.dataset.uploadLimit), sample:root.dataset.sample,
  rows:SAMPLE_ROWS.map(row => ({
    ...normalizeRecord(fromArray(row)), id:++serial, demo:true, source:'Contoh',
    site:defaultSite, shift:'1', date:'2026-11-28', channel:'CH 01 / Hauling',
  })),
  filters:newFilters(), live:{site:'',channel:'',shift:''}, liveSpeech:null, latestSpeech:null, rowLimit:100,
  dataMeta:newMetadata(), audioMeta:newMetadata(), dataFile:null, upload:null, mapping:{}, pending:[],
  dataResult:null, audioFiles:[], audioIndex:0, audioRefs:new Map(), selected:null, recordBack:'review',
  sources:[
    ['DMR / Motorola','Recording server','CH 01 / Hauling'],
    ['Analog VHF/UHF','Audio interface','VHF / UHF'],
    ['SIP / RTP','Audio stream','Asterisk'],
    ['PoC radio','Provider API / SDK','PoC'],
  ].map(([type,method,channel]) => ({ ...newSource(), id:++serial, name:type, type, method, channel, example:true })),
  sourceDraft:newSource(), settings:newSettings(), export:newExport(), savedExport:newExport(),
  history:[], historyFilter:'', audit:[], auditFilter:{ date:'', kind:'', user:'' },
};
const vocabulary = createRadioVocabulary(root.dataset.userId);
const speech = createLiveSpeech({
  getHints: () => vocabulary.hints(s.live.site || defaultSite,s.settings.language),
  onState(state) {
    s.liveSpeech = state;
    renderLiveSpeech();
  },
  onTransmission: saveLiveTransmission,
});
let hourlyMessage='Pilih mode dan mulai dengarkan radio.';
let hourlyState=null, batchQueue=Promise.resolve(), batchPending=0;
const hourly=new createHourlyRecorder({
  onState(state){hourlyState=state;renderHourly();},
  onBatch(batch){
    // Keep recordings in session history before starting inference.
    const entries=batch.clips.map((clip,index)=>{
      const stamp=new Date(clip.startedAt).toISOString().replace(/[:.]/g,'-');
      return addHistory('Radio Batch','radio_'+stamp+'_'+(index+1)+'.'+clip.extension,{status:'Antrean',blob:clip.blob,clip});
    });
    batchPending+=entries.length;
    hourlyMessage=entries.length+' klip masuk antrean transkripsi'+(batch.partial?' (parsial)':' per jam')+'.';
    renderHourly();
    batchQueue=batchQueue.then(()=>processHourly(batch,entries)).catch(error=>{hourlyMessage=error.message;renderHourly();});
  },
  onError(message){hourlyMessage=message;renderHourly();},
});
function renderHourly(){
  const el=$('[data-hourly-status]');if(!el)return;
  const recording=hourlyState?.active?'Merekam · '+hourlyState.clips+' klip · batch berikutnya '+clock.format(new Date(hourlyState.deadline))+' WIB. ':'';
  el.textContent=recording+(batchPending?batchPending+' klip menunggu/diproses. ':'')+hourlyMessage;
}
async function processHourly(batch,entries){
  const controller=new AbortController();
  const local=createFileTranscriber(controller.signal,update=>{
    hourlyMessage=update.type==='download'?'Menyiapkan model Whisper di browser · '+update.progress+'%':'Mengenali suara batch per jam…';renderHourly();
  });
  try{
    for(const entry of entries){
      const clip=entry.clip;
      try{
        entry.status='Diproses';
        const text=await local.transcribe(new File([clip.blob],entry.name,{type:clip.blob.type}),batch.meta.language);
        entry.transcript=text;
        // A clip can contain several reports. Existing parser detects conflicts;
        // never auto-validate a batch result without reliable confidence.
        const receivedAt=new Date(clip.startedAt);
        const fields=liveProductionRecord(text,0,clock.format(receivedAt).replaceAll('.',':'),[]);
        if(fields){
          const row={...fields,date:day.format(receivedAt),site:batch.meta.site,shift:batch.meta.shift,channel:batch.meta.channel,transcript:text,source:'Live Radio · Batch',speechLanguage:batch.meta.language,demo:false};
          if(!s.rows.some(other=>!other.demo&&recordKey(other)===recordKey(row))){
            row.id=++serial;
            s.audioRefs.set(row.id,URL.createObjectURL(clip.blob));
            s.rows.unshift(row);entry.recordId=row.id;
            audit('Live Radio','Batch '+(row.Unit||'Unit belum terdeteksi')+' · '+row.Valid,'Sistem');
          }
        }
        entry.status='Selesai';
      }catch(error){entry.status='Gagal';entry.error=error.message;}
      finally{batchPending--;renderHourly();}
      if(s.page==='history'||s.page==='data'||s.page==='review')render();
    }
  }finally{local.close();}
  hourlyMessage='Batch selesai. Periksa Validation Queue; rekaman asli hasil capture dapat diunduh dari File History.';
  renderHourly();
  if(s.page==='live'){const results=$('[data-live-results]');if(results&&!results.contains(document.activeElement)){results.innerHTML=liveResults(s);bindPlayers(results);}}
}
s.filteredRows = () => s.rows.filter(row => {
  const filter = s.filters;
  const queue = s.page === 'review';
  return (!queue || ['Noise','Incomplete'].includes(row.Valid)) &&
    (!filter.status || row.Valid === filter.status) &&
    (queue || ((!filter.date || row.date === filter.date) && (!filter.site || row.site === filter.site) &&
      (!filter.shift || row.shift === filter.shift) && (!filter.material || row.Material === filter.material))) &&
    (!filter.search || [row.Unit,row.EXC].some(label => label.toLowerCase().includes(filter.search.toLowerCase())));
});
s.exportRows = scope => s.rows.filter(row => row.Valid === 'Valid' && !row.demo &&
  (!scope.date || row.date === scope.date) && (!scope.site || row.site === scope.site) && (!scope.shift || row.shift === scope.shift));
s.exportName = (scope, format) => {
  const period = scope.date || dateNow();
  const site = scope.site ? '_' + scope.site.toLowerCase().replaceAll(' ', '-') : '';
  const shift = scope.shift ? '_shift' + scope.shift : '';
  return 'production_' + period.replaceAll('-', '') + site + shift + '.' + format;
};
s.dataSummary = rows => ({
  total:rows.length, duplicates:rows.filter(row => row.duplicate).length,
  valid:rows.filter(row => !row.duplicate && row.Valid === 'Valid').length,
  review:rows.filter(row => !row.duplicate && ['Noise','Incomplete'].includes(row.Valid)).length,
});

function audit(kind, message, user = s.user) {
  s.audit.unshift({ kind, message, user, date:dateNow(), time:timeNow() });
}
function addHistory(type, name, extra) {
  const entry = { type, name, id:++serial, time:timeNow(), status:'Selesai', ...extra };
  s.history.unshift(entry);
  return entry;
}

function render() {
  const active = s.page === 'record' ? topLevel[s.recordBack] || s.recordBack : topLevel[s.page] || s.page;
  for (const item of root.querySelectorAll('[data-page]')) {
    if (item.dataset.page === active) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
  s.audioCurrent = s.audioFiles[s.audioIndex];
  content.innerHTML = screens[s.page](s);
  if (s.page === 'live') {
    monitor.show();
    renderLiveSpeech();
    renderHourly();
  }
  bindPlayers(content);
}

function bindPlayers(scope) {
  for (const audio of scope.querySelectorAll('[data-playback] audio')) {
    const playback = audio.closest('[data-playback]');
    for (const event of ['loadedmetadata','timeupdate','play','pause','ended','error']) {
      audio.addEventListener(event, () => updatePlayer(audio,playback,event));
    }
  }
}

function renderLiveSpeech() {
  const status = $('[data-speech-status]');
  if (!status) return;
  const state = s.liveSpeech;
  if (state) {
    status.textContent = state.label;
    status.className = 'r-badge ' + state.tone;
    const message = $('[data-speech-message]');
    if (message.textContent !== state.message) message.textContent = state.message;
    $('[data-speech-install]').hidden = !state.offerInstall;
    const interim = $('[data-speech-interim]');
    interim.textContent = state.interim;
    interim.hidden = !state.interim;
  }
  $('[data-speech-empty]').hidden = Boolean(state?.interim || s.latestSpeech);
  if (s.latestSpeech) {
    $('[data-speech-latest]').hidden = false;
    $('[data-speech-final]').textContent = s.latestSpeech.text;
    const result = $('[data-speech-result]');
    result.textContent = s.latestSpeech.label;
    result.className = 'r-badge ' + s.latestSpeech.tone;
    $('[data-speech-review]').hidden = !s.latestSpeech.review;
  }
}

function saveLiveTransmission({text,alternatives,confidence,receivedAt}) {
  const time = clock.format(receivedAt).replaceAll('.',':');
  const clipped=monitor.hasRecentClipping();
  const fields = liveProductionRecord(text,clipped?0:confidence,time,alternatives);
  if (!fields) {
    s.latestSpeech = {text,label:'Ucapan tanpa field produksi',tone:''};
    renderLiveSpeech();
    return;
  }
  const row = {
    ...fields, date:day.format(receivedAt), site:s.live.site || defaultSite,
    shift:s.live.shift || '1', channel:s.live.channel || 'Receiver lokal',
    transcript:text, source:'Live Radio', speechLanguage:s.settings.language, demo:false,
  };
  if (s.rows.some(other => !other.demo && recordKey(other) === recordKey(row))) return;
  row.id = ++serial;
  s.rows.unshift(row);
  audit('Live Radio',(row.Unit || 'Unit belum terdeteksi') + ' · ' + row.Valid,'Sistem');
  const valid = row.Valid === 'Valid';
  if (valid) queueAutoExport();
  s.latestSpeech = {text,label:valid ? 'Masuk Production Data' : clipped ? 'Clipping terdeteksi · perlu review' : 'Masuk Validation Queue',tone:valid ? 'valid' : 'warning',review:valid ? null : row.id};
  renderLiveSpeech();
  const results = $('[data-live-results]');
  if (results && !results.contains(document.activeElement)) {
    results.innerHTML = liveResults(s);
    bindPlayers(results);
  }
}

function openDrawer(open, restore = true) {
  open = open && mobileLayout.matches;
  if (!open && !nav.classList.contains('open')) return;
  nav.classList.toggle('open', open);
  root.querySelector('.r-shade').hidden = !open;
  mobileMenu.setAttribute('aria-expanded', String(open));
  if (open) {
    nav.setAttribute('role','dialog');
    nav.setAttribute('aria-modal','true');
  } else {
    nav.removeAttribute('role');
    nav.removeAttribute('aria-modal');
  }
  root.querySelector('.radio-mobile-header').inert = open;
  content.closest('main').inert = open;
  root.querySelector('.radio-bottom').inert = open;
  nav.inert = mobileLayout.matches && !open;
  document.body.classList.toggle('radio-drawer-open', open);
  if (open) nav.querySelector('[data-drawer]').focus();
  else if (restore && mobileLayout.matches) mobileMenu.focus();
}

function go(page, { focus = true, preserveTask = false } = {}) {
  if (s.page === 'live' && page !== 'live') monitor.stop();
  if (!preserveTask && foreground) {
    foreground.abort();
    foreground = null;
  }
  if ((s.page === 'review' || page === 'review') && s.page !== page &&
      !(page === 'review' && s.page === 'record')) s.filters = newFilters();
  openDrawer(false, false);
  s.page = page;
  render();
  if (focus) {
    $('h1').focus({ preventScroll:true });
    window.scrollTo(0,0);
  }
}

function popup(tone, title, message, buttons = [['Tutup',null]]) {
  const symbols = { success:'tick', warning:'alert', danger:'close', confirm:'question', info:'info' };
  const feedback = root.querySelector('#radio-feedback');
  feedback.className = 'r-feedback ' + tone;
  feedback.innerHTML = icon(symbols[tone]);
  root.querySelector('#radio-dialog-title').textContent = title;
  root.querySelector('#radio-dialog-message').textContent = message;
  const box = root.querySelector('#radio-dialog-actions');
  box.replaceChildren(...buttons.map(([label,callback,symbol],index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'r-button ' + (index ? '' : tone === 'confirm' || tone === 'info' ? 'primary' : tone);
    button.innerHTML = icon(symbol || (callback ? 'right' : 'close')) + esc(label);
    button.addEventListener('click', async () => {
      dialog.close();
      try { await callback?.(); }
      catch (error) { problem(error); }
    });
    return button;
  }));
  if (!dialog.open) dialog.showModal();
  (buttons.length > 1 && tone === 'confirm' ? box.lastElementChild : box.firstElementChild).focus();
}

function problem(error, title = 'Proses gagal') {
  if (error?.name === 'AbortError') return;
  popup('danger', title, error.message || String(error));
}

async function request(action, data, signal) {
  const multipart = data instanceof FormData;
  const response = await fetch('/radio/' + action,{
    method:'POST', body:multipart ? data : JSON.stringify({ ...data, csrf:root.dataset.csrf }),
    headers:multipart ? {} : {'Content-Type':'application/json'}, signal,
  });
  if (response.redirected && !response.url.endsWith('/radio/' + action)) {
    throw new Error('Sesi telah berakhir. Muat ulang halaman dan masuk kembali.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || (response.status === 413 ? 'File melebihi batas unggah server.' : 'Permintaan gagal (' + response.status + ').'));
  }
  return response;
}
function formFile(file) {
  const data = new FormData();
  data.append('csrf',root.dataset.csrf);
  data.append('language',s.settings.language);
  data.append('file',file);
  return data;
}

function chosenFiles(inputId, files, demo = false) {
  const byteLimit = s.uploadLimit * 1024 * 1024;
  if (inputId === 'radio-file') {
    const file = files[0];
    if (!file?.size || file.size > byteLimit || !/\.(csv|xlsx)$/i.test(file.name)) {
      popup('danger','Format file tidak didukung','Pilih XLSX atau CSV berisi data, maksimal ' + s.uploadLimit + ' MB.');
      return;
    }
    s.dataFile = file;
    s.fileExample = demo;
    s.upload = null;
  } else {
    const accepted = files.filter(file => file.size > 0 && file.size <= byteLimit && audioExt.test(file.name)).slice(0,10);
    if (!accepted.length) {
      popup('danger','Format audio tidak didukung','Pilih rekaman WAV, MP3, M4A, OGG, WebM, atau FLAC dengan ukuran yang sesuai.');
      return;
    }
    // Previously saved recordings stay available from their record and File History.
    for (const item of s.audioFiles) {
      if (item.url && !item.saved) URL.revokeObjectURL(item.url);
    }
    s.audioFiles = accepted.map(file => ({ file,demo, url:URL.createObjectURL(file), text:'', fields:{}, meta:{...s.audioMeta} }));
    s.audioIndex = 0;
    if (accepted.length !== files.length) {
      popup('warning','Sebagian file dilewati','Maksimal 10 rekaman per batch. Periksa format dan batas ' + s.uploadLimit + ' MB per file.');
    }
  }
  // Keep the chooser in place so closing the feedback returns focus to it.
  const status = document.getElementById(inputId).closest('.r-drop').querySelector('[role="status"]');
  status.textContent = (inputId === 'radio-file' ? [s.dataFile] : s.audioFiles.map(item => item.file))
    .map(file => file.name).join(' · ');
}

async function chooseSample(format) {
  const audio = format === 'audio';
  const expectedPage = audio ? 'audio' : 'upload';
  const result = await fetch(audio ? s.sample : '/radio/template?sample=' + format);
  if (!result.ok || result.redirected) throw new Error('File contoh belum bisa diambil.');
  const blob = await result.blob();
  if (s.page !== expectedPage) return;
  const name = audio ? 'radio-contoh.mp3' : 'radio-contoh.' + format;
  chosenFiles(audio ? 'radio-audio' : 'radio-file',[new File([blob],name,{type:blob.type})],true);
  popup('success',audio ? 'Audio contoh dipilih' : 'File contoh ' + format.toUpperCase() + ' dipilih',
    'Contoh dapat dipakai untuk mencoba alur dan dikecualikan dari export produksi.');
}

function readMetadata() {
  const metadata = { date:value('date'), site:value('site'), shift:value('shift'), channel:value('channel') };
  if (!metadata.date) {
    popup('warning','Tanggal produksi belum diisi','Pilih tanggal produksi untuk batch ini.');
    return null;
  }
  return metadata;
}

async function parseData() {
  if (!s.dataFile) return popup('warning','File belum dipilih','Pilih file Excel atau CSV terlebih dahulu.');
  const metadata = readMetadata();
  if (!metadata) return;
  s.dataMeta = metadata;
  if (s.upload) {
    s.upload.meta = metadata;
    return go('mapping');
  }
  const file = s.dataFile;
  const controller = new AbortController();
  foreground = controller;
  try {
    const response = await request('parse',formFile(file),controller.signal);
    const parsed = await response.json();
    if (foreground !== controller || s.dataFile !== file) return;
    s.upload = { ...parsed, name:file.name, meta:metadata, demo:s.fileExample };
    s.mapping = Object.fromEntries(HEADERS.map(field => {
      const index = parsed.headers.findIndex(header => aliases[field].includes(header.toLowerCase().replace(/[^a-z0-9]/g,'')));
      return [field, index < 0 ? '' : String(index)];
    }));
    go('mapping');
  } finally { if (foreground === controller) foreground = null; }
}

function previewData() {
  s.mapping = Object.fromEntries(HEADERS.map(field => [field,value(field)]));
  const mapped = Object.values(s.mapping).filter(Boolean);
  if (REQUIRED_FIELDS.some(field => s.mapping[field] === '') || new Set(mapped).size !== mapped.length) {
    return popup('warning','Mapping belum lengkap','Petakan setiap field wajib ke kolom sumber yang berbeda.');
  }
  const existing = new Set(s.rows.filter(row => row.demo === s.upload.demo).map(recordKey));
  s.pending = s.upload.rows.map(values => {
    const fields = Object.fromEntries(HEADERS.map(field => [field,s.mapping[field] === '' ? '' : values[Number(s.mapping[field])]]));
    fields.Time = importTime(fields.Time);
    const record = { ...s.upload.meta,...normalizeRecord(fields),source:'Import ' + s.upload.name,demo:s.upload.demo };
    const key = recordKey(record);
    record.duplicate = existing.has(key);
    existing.add(key);
    return record;
  });
  go('data-preview');
}

function finishImport() {
  const summary = s.dataSummary(s.pending);
  const batch = s.pending.filter(row => !row.duplicate).map(row => ({...row,id:++serial}));
  s.rows.unshift(...batch);
  s.dataResult = addHistory('Import Data',s.upload.name,{ ...summary,demo:s.upload.demo });
  audit('Import', s.upload.name + ' · ' + batch.length + ' record ditambahkan' + (s.upload.demo ? ' · Contoh' : ''));
  if (!s.upload.demo && summary.valid) queueAutoExport();
  s.upload = null;
  s.dataFile = null;
  s.pending = [];
  go('data-result');
  popup('success','Import berhasil',batch.length + ' record ditambahkan. ' + summary.duplicates + ' duplikat dilewati.',
    [['Lihat hasil import',null,'eye'],['Lihat antrean review',() => go('review'),'check']]);
}

function extract(text, demo = false) {
  return extractProductionFields(text,demo ? '11:42:08' : '');
}

function beginAudio(manual = false) {
  const metadata = readMetadata();
  if (!metadata) return;
  s.audioMeta = metadata;
  if (!manual && !s.audioFiles.some(item => item.file)) {
    return popup('warning','Audio belum dipilih','Pilih minimal satu rekaman atau gunakan input manual.');
  }
  if (!s.audioFiles.length) {
    s.audioFiles = [{ text:'',fields:{},demo:false }];
    s.audioIndex = 0;
  }
  for (const item of s.audioFiles) if (!item.saved) item.meta = metadata;
  const pending = s.audioFiles.filter(item => item.file && !item.saved && !item.text);
  if (manual || !pending.length) return go('audio-result');
  if (!s.provider || pending.every(item => item.demo)) return transcribeBatch(pending,true);
  popup('confirm','Mulai transkripsi?',pending.length + ' rekaman akan dikirim ke provider yang dikonfigurasi.',
    [['Mulai',() => transcribeBatch(pending,false),'wave'],['Batal',null]]);
}

async function transcribeBatch(items,useLocal) {
  const controller = new AbortController();
  foreground = controller;
  s.processing = { total:items.length,done:0,name:items.map(item => item.file.name).join(' · ') };
  go('audio-processing',{ preserveTask:true });
  const setStage = message => {
    if (foreground === controller) $('[data-transcribe-stage]').textContent = message;
  };
  const local = useLocal ? createFileTranscriber(controller.signal, update => {
    setStage(update.type === 'download' ? 'Mengunduh model di perangkat · ' +
      (update.part.includes('encoder') ? 'bagian 1' : 'bagian 2') + ' · ' + update.progress + '%' :
      'Mengenali ucapan dalam rekaman…');
  }) : null;
  try {
    for (const item of items) {
      setStage(local ? 'Membaca rekaman dan menyiapkan model di perangkat…' : 'Memproses rekaman dengan provider…');
      let text;
      let reference;
      try {
        reference = await radioAudioReference(item.file);
        controller.signal.throwIfAborted();
        text = reference?.transcript ?? (local ? await local.transcribe(item.file,s.settings.language) :
          (await (await request('transcribe',formFile(item.file),controller.signal)).json()).text);
      } catch (error) {
        if (controller.signal.aborted) return;
        item.error = error.message;
      }
      if (foreground !== controller) return;
      if (text) {
        item.error = '';
        item.text = text;
        item.reference = reference;
        item.demo ||= Boolean(reference);
        item.fields = reference?.fields ?? extract(text,item.demo);
        item.extractedFields = item.fields;
      }
      s.processing.done += 1;
      $('[data-transcribe-count]').textContent = s.processing.done + ' dari ' + s.processing.total + ' file selesai diproses.';
      $('progress').value = s.processing.done;
    }
  } finally {
    local?.close();
  }
  foreground = null;
  s.audioIndex = Math.max(0,s.audioFiles.indexOf(items[0]));
  go('audio-result');
}

function updateAudioDraft() {
  const item = s.audioCurrent;
  if (item.saved) return;
  item.text = value('transcript');
  item.fields = fields();
}

function saveAudio() {
  updateAudioDraft();
  const item = s.audioCurrent;
  const matchesReference = matchesAudioReference(item.fields,item.reference);
  const row = { ...item.meta, ...normalizeRecord({...item.fields,Valid:matchesReference ? 'Valid' : 'Noise'}), transcript:item.text, demo:item.demo,
    source:item.file ? 'Import Audio' : 'Transkrip manual' };
  if (!row.Unit) return popup('warning','Unit belum diisi','Isi Unit sebelum menyimpan hasil ke antrean review.');
  if (s.rows.some(other => other.demo === row.demo && recordKey(other) === recordKey(row))) {
    return popup('warning','Record duplikat','Record yang sama sudah ada dalam sesi ini.');
  }
  row.id = ++serial;
  if (item.url) s.audioRefs.set(row.id,item.url);
  s.rows.unshift(row);
  item.saved = true;
  item.recordId = row.id;
  item.fields = row;
  addHistory('Import Audio',item.file?.name || 'Transkrip manual',{ demo:item.demo, recordId:row.id });
  audit('Import',matchesReference ? 'Rekaman contoh ' + row.Unit + ' cocok dengan referensi' : 'Record audio ' + row.Unit + ' masuk antrean review');
  render();
  if (matchesReference) {
    return popup('success','Contoh valid tersimpan','Field cocok dengan naskah rekaman contoh DH. Record ini tersedia untuk uji coba.',
      [['Lihat data produksi',() => { s.filters = newFilters(); go('data'); },'table'],['Lanjutkan batch',null]]);
  }
  popup('success','Hasil audio tersimpan','Periksa dan validasi record sebelum mengekspornya.',
    [['Review hasil',() => openRecord(row.id),'edit'],['Lanjutkan batch',null]]);
}

function openRecord(id) {
  const record = byId(id);
  if (!record) return;
  if (s.page === 'audio-result') updateAudioDraft();
  s.selected = record;
  s.recordBack = ['dashboard','live','review','data','history','audio-result'].includes(s.page) ? s.page : 'review';
  go('record');
}
function saveRecord(status) {
  const row = s.selected;
  const result = normalizeRecord({ ...fields(), Valid:status });
  if (status === 'Valid' && result.Valid !== 'Valid') {
    return popup('warning','Data belum lengkap','Isi Unit, EXC, Load berupa angka, Material, dan Time dengan format HH:MM atau HH:MM:SS.');
  }
  const updated = { ...row,...result };
  if (status === 'Valid' && s.rows.some(other => other.id !== row.id && other.demo === row.demo &&
      other.Valid === 'Valid' && recordKey(other) === recordKey(updated))) {
    return popup('warning','Record duplikat','Record valid dengan nilai yang sama sudah tersimpan.');
  }
  const save = () => {
    Object.assign(row,result);
    if (status === 'Valid' && !row.demo && row.source === 'Live Radio') {
      vocabulary.remember(row.site,row.speechLanguage,row);
    }
    if (s.latestSpeech?.review === row.id && status !== 'Incomplete') {
      s.latestSpeech = {text:row.transcript, label:status === 'Valid' ? 'Masuk Production Data' : 'Ditandai invalid',
        tone:status === 'Valid' ? 'valid' : 'warning'};
    }
    audit('Validasi',row.Unit + ' · ' + row.Valid + (row.demo ? ' · Contoh' : ''));
    if (!row.demo) queueAutoExport();
    if (status === 'Valid') {
      s.filters = newFilters();
      go('data');
      popup('success','Validasi berhasil',row.Unit + (row.demo ? ' berhasil divalidasi sebagai data contoh.' : ' masuk ke data produksi.'),
        [['Lihat data produksi',null,'table']]);
    } else {
      go('review');
      popup(status === 'Invalid' ? 'danger' : 'warning',status === 'Invalid' ? 'Record ditandai invalid' : 'Data belum lengkap',
        status === 'Invalid' ? 'Record disimpan di Production Data dengan status Invalid.' : 'Record tetap ada dalam antrean review.',
        [['Kembali ke antrean',null,'left']]);
    }
  };
  if (status === 'Invalid') {
    return popup('confirm','Tandai record invalid?','Record dengan status Invalid dikecualikan dari export.',
      [['Tandai invalid',save,'close'],['Batal',null]]);
  }
  save();
}

function startExport(format) {
  s.export = { ...s.savedExport,format,date:s.filters.date,site:s.filters.site,shift:s.filters.shift };
  go('export');
}
function readExport() {
  return { date:value('date'),site:value('site'),shift:value('shift'),format:value('format'),auto:$('[name=auto]').checked };
}
async function generateExport(entry, { download = false, retry = false } = {}) {
  try {
    const response = await request('export',{ format:entry.format, rows:entry.rows });
    const blob = await response.blob();
    const type = entry.format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (!blob.size || !blob.type.startsWith(type)) throw new Error('Format file yang diterima tidak sesuai.');
    entry.status = 'Selesai';
    entry.blob = blob;
    entry.error = '';
    if (download) downloadFile(entry);
    audit('Export',entry.name + ' · ' + entry.rows.length + ' record valid',entry.auto ? 'Sistem' : s.user);
    if (s.page === 'history') render();
    if (!entry.auto || retry) {
      popup('success','Export berhasil',entry.name + ' · ' + entry.rows.length + ' record valid.',
        [['File History',() => go('history'),'history'],['Tutup',null]]);
    }
  } catch (error) {
    entry.status = 'Gagal';
    entry.error = error.message;
    audit('Export','Export gagal · ' + entry.name,entry.auto ? 'Sistem' : s.user);
    if (s.page === 'history') render();
    if (!entry.auto || retry) {
      popup('danger','Export gagal',error.message,[['Ulangi export',() => generateExport(entry,{download:true,retry:true}),'refresh'],['Kembali',null]]);
    }
  }
}
function downloadFile(entry) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(entry.blob);
  link.href = url;
  link.download = entry.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),30000);
}
function exportBatch(scope, format, { automatic = false, rows = s.exportRows(scope) } = {}) {
  const name=s.exportName(scope,format);
  const stamp=timeNow().slice(0,5).replace(':','');
  const entry = addHistory('Export',automatic?name.replace('.'+format,'_'+stamp+'.'+format):name,{
    format,rows:rows.map(row => Object.fromEntries(HEADERS.map(field => [field,row[field]]))),
    status:'Diproses',auto:automatic,
  });
  return generateExport(entry,{ download:!automatic });
}
let lastAutomaticSignature = '';
let exportTimer,exportDirty=false;
function scheduleHourlyExport(){
  clearTimeout(exportTimer);
  exportTimer=setTimeout(()=>{
    if(exportDirty&&s.settings.auto){exportDirty=false;runHourlyExport();}
    scheduleHourlyExport();
  },Math.max(50,nextHour(Date.now())-Date.now()));
}
function queueAutoExport(){if(s.settings.auto)exportDirty=true;}
function runHourlyExport() {
  if (!s.settings.auto) return;
  const scope = {...s.savedExport};
  const rows = s.exportRows(scope).map(row => ({...row}));
  const signature = JSON.stringify(rows.map(row => HEADERS.map(field => row[field])));
  if (signature === lastAutomaticSignature) return;
  lastAutomaticSignature = signature;
  if (!rows.length) return;
  autoQueue = autoQueue.then(() => exportBatch(scope,scope.format,{ automatic:true,rows }));
}
function saveExport() {
  s.export = readExport();
  s.savedExport = {...s.export};
  s.settings = {...s.settings,format:s.export.format,auto:s.export.auto};
  lastAutomaticSignature = '';
  if(s.settings.auto)exportDirty=true;
  audit('Pengaturan','Pengaturan export disimpan');
  popup('success','Pengaturan tersimpan',s.settings.auto ? 'Export otomatis setiap pergantian jam WIB selama halaman Radio Operations terbuka.' : 'Export manual tersedia melalui preview.');
}
function openHistory(id) {
  const entry = s.history.find(item => item.id === Number(id));
  if (!entry || entry.status === 'Diproses') return;
  if (entry.type === 'Import Data') {
    s.dataResult = entry;
    return go('data-result');
  }
  if (entry.type === 'Import Audio') return openRecord(entry.recordId);
  if(entry.type==='Radio Batch')return popup('info','Rekaman batch',entry.error||entry.transcript||'Menunggu transkripsi.',[['Unduh audio',()=>downloadFile(entry),'download'],...(entry.recordId?[['Review hasil',()=>openRecord(entry.recordId),'edit']]:[]),['Tutup',null]]);
  if (entry.status === 'Gagal') return popup('confirm','Ulangi export?',entry.error,[['Ulangi export',() =>
    generateExport(entry,{download:true,retry:true}),'refresh'],['Batal',null]]);
  popup('info','Detail export',entry.name + ' · ' + entry.rows.length + ' record · ' + entry.time + ' WIB',
    [['Unduh file',() => downloadFile(entry),'download'],['Tutup',null]]);
}

function sourceValues() {
  return {...s.sourceDraft,name:value('name'),type:value('type'),method:value('method'),endpoint:value('endpoint'),channel:value('channel')};
}
function checkSource(source) {
  if (!source.endpoint) return popup('warning','Endpoint belum diisi','Isi endpoint atau path yang diberikan pengelola radio.');
  popup('danger','Koneksi radio belum tersedia','Konfigurasi tersimpan di workspace. Uji koneksi aktual memerlukan adapter gateway yang terhubung ke aplikasi.');
}
function saveSource() {
  const source = sourceValues();
  if (!source.name || !source.endpoint) {
    return popup('warning','Data belum lengkap','Isi nama dan endpoint atau path sumber radio.');
  }
  const index = s.sources.findIndex(item => item.id === source.id);
  if (index === -1) s.sources.push({...source,id:++serial});
  else s.sources[index] = {...source,example:false};
  audit('Sumber',(index === -1 ? 'Tambah sumber ' : 'Ubah sumber ') + source.name);
  go('sources');
  popup('success','Sumber tersimpan','Konfigurasi ' + source.name + ' tersedia selama sesi ini.');
}
function saveSettings() {
  s.settings = {...s.settings,language:value('language'),format:value('defaultFormat')};
  s.export.format = s.savedExport.format = s.settings.format;
  audit('Pengaturan','Pengaturan radio disimpan');
  popup('success','Pengaturan tersimpan','Bahasa transkripsi dan format default sudah diperbarui.');
}
function testProvider() {
  if (!s.provider) return popup('danger','Koneksi gagal','Provider speech-to-text belum dikonfigurasi pada server.');
  popup('confirm','Uji koneksi STT?','Rekaman contoh akan dikirim ke provider yang dikonfigurasi.',
    [['Uji koneksi',async () => {
      const response = await fetch(s.sample);
      if (!response.ok) throw new Error('Rekaman contoh tidak tersedia.');
      const result = await request('transcribe',formFile(new File([await response.blob()],'radio-contoh.mp3',{type:'audio/mpeg'})));
      const { text } = await result.json();
      if (s.page === 'settings') popup('success','Koneksi berhasil','Provider mengembalikan transkrip: ' + text.slice(0,180));
    },'plug'],['Batal',null]]);
}

function formatDuration(seconds) {
  const duration = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  return String(Math.floor(duration / 60)).padStart(2,'0') + ':' + String(duration % 60).padStart(2,'0');
}
function updatePlayer(audio, player, event) {
  const running = !audio.paused && !audio.ended;
  player.querySelector('[data-action=play]').disabled = running || Boolean(audio.error);
  player.querySelector('[data-action=pause]').disabled = !running;
  player.querySelector('[data-action=stop]').disabled = !running && !audio.currentTime;
  player.querySelector('.r-timer').textContent = formatDuration(audio.currentTime) + ' / ' + formatDuration(audio.duration);
  const bars = [...player.querySelectorAll('.r-wave i')];
  const progress = audio.duration ? audio.currentTime / audio.duration : 0;
  for (const [index,bar] of bars.entries()) bar.classList.toggle('played',index / bars.length < progress);
  if (event === 'error') player.querySelector('.r-player-error').hidden = false;
}

async function playback(action, button) {
  const player = button.closest('[data-playback]');
  const audio = player.querySelector('audio');
  try {
    if (action === 'play') {
      monitor.stop();
      await audio.play();
    }
    else {
      audio.pause();
      if (action === 'stop') audio.currentTime = 0;
    }
  } catch {
    player.querySelector('.r-player-error').hidden = false;
  }
  updatePlayer(audio,player);
}

function navigate(target) {
  if (target === 'add-source') s.sourceDraft = newSource();
  if (s.page === 'audio-result') updateAudioDraft();
  if (target === 'export' && s.page !== 'export-preview') s.export = {...s.savedExport};
  go(target);
}

const viewOnly = new Set(['go','browse','record','more-data','reset-filter','export-preview','format','download',
  'history','check-source','play','pause','stop','close-dialog','logout']);

async function act(command, button) {
  const [action, argument] = command.split(':');
  if (!s.canEdit && !viewOnly.has(action)) return;
  switch (action) {
    case 'speech-install': return speech.install();
    case 'speech-review': return openRecord(s.latestSpeech?.review);
    case 'go': return navigate(argument);
    case 'browse': return document.getElementById(argument).click();
    case 'record': return openRecord(argument);
    case 'sample': return chooseSample(argument);
    case 'parse': return parseData();
    case 'data-preview': return previewData();
    case 'confirm-import': return popup('confirm','Konfirmasi import?',
      (s.pending.length - s.dataSummary(s.pending).duplicates) + ' record baru akan ditambahkan.',
      [['Konfirmasi import',finishImport,'check'],['Kembali',null]]);
    case 'cancel-import': return popup('confirm','Batalkan import?','Perubahan pada batch ini akan dibuang.',
      [['Ya, batalkan',() => { s.pending = []; s.upload = null; s.dataFile = null; go('import'); },'close'],['Kembali',null]]);
    case 'restart-import':
      s.dataFile = null;
      return go('upload');
    case 'transcribe': return beginAudio();
    case 'manual-audio': return beginAudio(true);
    case 'cancel-transcribe': return go('audio');
    case 'extract': {
      updateAudioDraft();
      const item = s.audioCurrent;
      const next = item.reference?.transcript === item.text ? item.reference.fields : extract(item.text);
      for (const [field,result] of Object.entries(next)) {
        if (result || item.fields[field] === item.extractedFields?.[field]) {
          $('[name="' + field + '"]').value = result;
        }
      }
      item.extractedFields = next;
      updateAudioDraft();
      return popup('info','Ekstraksi selesai','Periksa hasil ekstraksi. Isi sendiri nilai yang belum tersedia.');
    }
    case 'audio-prev':
    case 'audio-next':
      updateAudioDraft();
      s.audioIndex += action === 'audio-prev' ? -1 : 1;
      return go('audio-result');
    case 'save-audio': return saveAudio();
    case 'validate': return saveRecord('Valid');
    case 'mark-incomplete': return saveRecord('Incomplete');
    case 'invalidate': return saveRecord('Invalid');
    case 'more-data':
      s.rowLimit += 100;
      render();
      return $('[data-action=more-data]')?.focus();
    case 'reset-filter':
      s.filters = newFilters();
      render();
      return $('[data-form=record-filter] select')?.focus();
    case 'format': return startExport(argument);
    case 'export-preview':
      s.export = readExport();
      return go('export-preview');
    case 'save-export': return saveExport();
    case 'download': return exportBatch(s.export,argument);
    case 'history': return openHistory(argument);
    case 'edit-source':
      s.sourceDraft = {...s.sources.find(source => source.id === Number(argument))};
      return go('add-source');
    case 'check-source': return checkSource(s.sources.find(source => source.id === Number(argument)));
    case 'check-source-form': return checkSource(sourceValues());
    case 'save-source': return saveSource();
    case 'remove-source': {
      const source = s.sources.find(item => item.id === Number(argument));
      return popup('confirm','Hapus sumber radio?',source.name + ' akan dihapus dari daftar konfigurasi.',
        [['Hapus sumber',() => {
          s.sources = s.sources.filter(item => item !== source);
          audit('Sumber','Hapus sumber ' + source.name);
          render();
        },'trash'],['Batal',null]]);
    }
    case 'save-settings': return saveSettings();
    case 'test-provider': return testProvider();
    case 'reset-settings': return popup('confirm','Reset pengaturan?','Bahasa Indonesia, format Excel dan export otomatis per jam akan dipakai kembali.',
      [['Reset',() => {
        s.settings = newSettings();
        s.savedExport = newExport();
        s.export = {...s.savedExport};
        lastAutomaticSignature = '';
        audit('Pengaturan','Pengaturan radio direset');
        render();
        popup('success','Pengaturan direset','Pengaturan default sudah diterapkan.');
      },'refresh'],['Batal',null]]);
    case 'play':
    case 'pause':
    case 'stop': return playback(action,button);
    case 'close-dialog': return dialog.close();
    case 'logout': return popup('confirm','Keluar dari Radio Operations?','Anda akan keluar dari DHOCC. Data sesi radio yang belum diunduh akan hilang.',
      [['Keluar',() => document.getElementById('radio-logout').requestSubmit(),'logout'],['Batal',null]]);
  }
}

for (const element of root.querySelectorAll('[data-icon]')) element.insertAdjacentHTML('afterbegin',icon(element.dataset.icon));
nav.inert = mobileLayout.matches;
mobileLayout.addEventListener('change', () => {
  if (!mobileLayout.matches) openDrawer(false,false);
  nav.inert = mobileLayout.matches && !nav.classList.contains('open');
});

root.addEventListener('click',async event => {
  const drawer = event.target.closest('[data-drawer]');
  if (drawer) return openDrawer(drawer.dataset.drawer === 'open');
  const button = event.target.closest('button');
  if (!button || button.disabled || button.dataset.pending) return;
  if (button.dataset.page) return navigate(button.dataset.page);
  if (!button.dataset.action) return;
  button.dataset.pending = 'true';
  try { await act(button.dataset.action, button); }
  catch (error) { problem(error); }
  finally { delete button.dataset.pending; }
});

function formValues(form) {
  return Object.fromEntries(new FormData(form));
}

root.addEventListener('submit', event => {
  const form = event.target.closest('[data-form]');
  if (!form) return;
  event.preventDefault();
  if (form.dataset.form === 'record-filter') {
    s.filters = {...newFilters(), ...formValues(form),search:String(formValues(form).search || '').trim()};
    s.rowLimit = 100;
    const active = document.activeElement?.name;
    render();
    ($('[name="' + active + '"]') || $('[data-form=record-filter] [type=submit]'))?.focus();
  }
});

root.addEventListener('change',event => {
  const target = event.target;
  if (s.canEdit && ['radio-file','radio-audio'].includes(target.id) && target.files.length) {
    chosenFiles(target.id,[...target.files]);
    target.value = '';
    return;
  }
  const liveForms = { 'live-filter':'live', 'audit-filter':'auditFilter', 'history-filter':'historyFilter' };
  const form = target.closest('[data-form]');
  const filter = liveForms[form?.dataset.form];
  if (filter) {
    if (filter === 'historyFilter') s.historyFilter = target.value;
    else s[filter] = formValues(form);
    render();
    $('[name="' + target.name + '"]')?.focus();
  }
  if (s.canEdit && ['upload','audio'].includes(s.page) && ['date','site','shift','channel'].includes(target.name)) {
    const meta = s.page === 'upload' ? s.dataMeta : s.audioMeta;
    meta[target.name] = target.value;
  }
  if (s.page === 'mapping' && HEADERS.includes(target.name)) s.mapping[target.name] = target.value;
  if (s.page === 'audio-result' && (target.name === 'transcript' || REQUIRED_FIELDS.includes(target.name))) updateAudioDraft();
});

for (const type of ['dragover','dragleave','drop']) {
  root.addEventListener(type,event => {
    const zone = event.target.closest('[data-drop]');
    if (!zone || !s.canEdit) return;
    event.preventDefault();
    zone.classList.toggle('r-drop-active',type === 'dragover');
    if (type === 'drop') chosenFiles(zone.dataset.drop,[...event.dataTransfer.files]);
  });
}
dialog.addEventListener('click',event => {
  if (event.target !== dialog) return;
  const {left,right,top,bottom} = dialog.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
});
document.addEventListener('keydown',event => {
  if (dialog.open || !nav.classList.contains('open')) return;
  if (event.key === 'Escape') return openDrawer(false);
  if (event.key !== 'Tab') return;
  const links = [...nav.querySelectorAll('button:not(:disabled),a[href]')];
  if (event.shiftKey && document.activeElement === links[0]) {
    event.preventDefault();
    links.at(-1).focus();
  } else if (!event.shiftKey && document.activeElement === links.at(-1)) {
    event.preventDefault();
    links[0].focus();
  }
});

scheduleHourlyExport();
render();
