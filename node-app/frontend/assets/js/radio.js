import { HEADERS, PRODUCTION_COLUMNS, RADIO_SITES, SAMPLE_ROWS, formatRadioTranscript, liveProductionRecord, normalizeRecord } from './radio-record.js';
import { automaticExport, esc, icon, liveResults, productionSheet, screens, topLevel } from './radio-view.js';
import { createLiveMonitor } from './radio-monitor.js';
import { createLiveSpeech } from './radio-speech.js';
import { createRadioVocabulary } from './radio-vocabulary.js';
import { nextHour } from './radio-hourly.js';

const root = document.querySelector('#radio-workspace');
const content = root.querySelector('#radio-content');
const dialog = root.querySelector('#radio-dialog');
const nav = root.querySelector('#radio-nav');
const defaultSite = RADIO_SITES[0];
const mobileMenu = root.querySelector('[data-drawer="open"]');
const mobileLayout = matchMedia('(max-width: 760px)');
const day = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Jakarta', year:'numeric', month:'2-digit', day:'2-digit' });
const clock = new Intl.DateTimeFormat('id-ID', { timeZone:'Asia/Jakarta', hour:'2-digit', minute:'2-digit',second:'2-digit', hourCycle:'h23' });
const dateNow = () => day.format(new Date());
const timeNow = () => clock.format(new Date()).replaceAll('.', ':');
const newFilters = () => ({ date:'', site:'', shift:'', status:'', material:'', search:'' });
const newSettings = () => ({ format:'xlsx', language:'id', auto:true });
const newExport = () => ({ date:'', site:'', shift:'', format:'xlsx', auto:true });
const newSource = () => ({ name:'', type:'DMR / Motorola', method:'Recording server', endpoint:'', channel:'' });
const $ = selector => content.querySelector(selector);
const value = name => $('[name="' + name + '"]')?.value.trim() || '';
const byId = id => s.rows.find(row => row.id === Number(id));
const fromArray = row => Object.fromEntries(HEADERS.map((field,i) => [field,row[i]]));
let serial = 0;
let autoQueue = Promise.resolve();
const s = {
  page:'dashboard', canEdit:root.dataset.edit === 'true', provider:root.dataset.provider === 'true', sample:root.dataset.sample,
  rows:SAMPLE_ROWS.map(row => ({
    ...normalizeRecord(fromArray(row)), id:++serial, demo:true, source:'Contoh',
    site:defaultSite, shift:'1', date:'2026-11-28', channel:'CH 01 / Hauling',
  })),
  filters:newFilters(), live:{site:defaultSite,channel:'CH 01 / Hauling',shift:'1'}, liveSpeech:null, latestSpeech:null,
  rowLimit:100, selected:null, editingTranscript:false, recordBack:'data', autoExport:null,
  sources:[
    ['DMR / Motorola','Recording server','CH 01 / Hauling'],
    ['Analog VHF/UHF','Audio interface','VHF / UHF'],
    ['SIP / RTP','Audio stream','Asterisk'],
    ['PoC radio','Provider API / SDK','PoC'],
  ].map(([type,method,channel]) => ({ ...newSource(), id:++serial, name:type, type, method, channel, example:true })),
  sourceDraft:newSource(), settings:newSettings(), export:newExport(), savedExport:newExport(),
};
const vocabulary = createRadioVocabulary(root.dataset.userId);
const speech = createLiveSpeech({
  getHints: () => vocabulary.hints(s.live.site || defaultSite,s.settings.language),
  getPrompt: (site,language,preview) => vocabulary.prompt(site,language,preview),
  onState(state) {
    s.liveSpeech = state;
    renderLiveSpeech();
  },
  onTransmission: saveLiveTransmission,
});
const capturePages = new Set(['live','data','record']);
const monitor = createLiveMonitor(root, {
  icon, canTranscribe:s.canEdit,
  pauseRecordings: () => content.querySelectorAll('[data-playback] audio').forEach(audio => audio.pause()),
  onInputStart(track,capture) {
    if (s.canEdit) void speech.start(track,s.settings.language,capture,{...s.live,language:s.settings.language});
  },
  onInputStop() { if (s.canEdit) speech.stop(); },
  onAudioLevel(db) { speech.audioLevel(db); },
  onCaptureChange: renderProductionMic,
});
s.records = () => {
  const rows = s.rows.filter(row => !row.demo);
  return rows.length ? rows : s.rows;
};
s.filteredRows = () => {
  const filter = s.filters;
  const search = filter.search.toLowerCase();
  return s.records().filter(row => (!filter.status || row.Valid === filter.status) &&
    (!filter.date || row.date === filter.date) && (!filter.site || row.site === filter.site) &&
    (!filter.shift || row.shift === filter.shift) && (!filter.material || row.Material === filter.material) &&
    (!search || [row.Unit,row.EXC,row.transcript].some(label => label?.toLowerCase().includes(search))));
};
s.exportRows = scope => s.rows.filter(row => !row.demo &&
  (!scope.date || row.date === scope.date) && (!scope.site || row.site === scope.site) && (!scope.shift || row.shift === scope.shift));
s.exportName = (scope, format) => {
  const period = scope.date || dateNow();
  const site = scope.site ? '_' + scope.site.toLowerCase().replaceAll(' ', '-') : '';
  const shift = scope.shift ? '_shift' + scope.shift : '';
  return 'production_' + period.replaceAll('-', '') + site + shift + '.' + format;
};
function render() {
  const page = s.page === 'record' ? s.recordBack : s.page;
  const active = topLevel[page] || page;
  for (const item of root.querySelectorAll('[data-page]')) {
    if (item.dataset.page === active) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
  content.innerHTML = screens[s.page](s);
  if (s.page === 'live') {
    monitor.show();
    renderLiveSpeech();
  }
  renderProductionMic(monitor.captureStatus());
  bindPlayers(content);
}

function renderProductionMic(status) {
  const control = $('[data-production-mic]');
  if (!control) return;
  control.hidden = !status;
  control.querySelector('[data-production-mic-status]').textContent = status === 'requesting' ? 'Menunggu izin mikrofon' : 'Mikrofon aktif';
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
    const interim = $('[data-speech-interim]');
    interim.textContent = formatRadioTranscript(vocabulary.correct(s.live.site,s.settings.language,state.interim),{interim:true});
    interim.hidden = !state.interim;
  }
  $('[data-speech-empty]').hidden = Boolean(state?.interim || s.latestSpeech);
  if (s.latestSpeech) {
    $('[data-speech-latest]').hidden = Boolean(state?.interim);
    $('[data-speech-final]').textContent = s.latestSpeech.text;
    $('[data-speech-final]').hidden = Boolean(state?.interim);
    const result = $('[data-speech-result]');
    result.textContent = s.latestSpeech.label;
    result.className = 'r-badge ' + s.latestSpeech.tone;
  }
}

function saveLiveTransmission({text,alternatives,receivedAt,metadata,captureId,provisional = false}) {
  const existing = captureId && s.rows.find(row => row.captureId === captureId);
  if (existing?.corrected) return;
  const recognizedTranscript = text.trim();
  const corrected = vocabulary.correct(metadata.site,metadata.language,recognizedTranscript);
  const transcript = formatRadioTranscript(corrected,{interim:provisional});
  const time = clock.format(receivedAt).replaceAll('.',':');
  let fields = liveProductionRecord(transcript,time,corrected === recognizedTranscript ? alternatives : []);
  if (!fields) return;
  if (provisional) fields = normalizeRecord({...fields,Valid:'Incomplete'});
  const row = {
    ...fields, ...metadata, date:day.format(receivedAt), channel:metadata.channel || 'Receiver lokal',
    transcript, recognizedTranscript, source:'Live Radio', demo:false, receivedAt, captureId,
  };
  if (receivedAt >= (s.latestSpeech?.receivedAt ?? 0)) {
    const label = provisional ? 'Masuk Production Data · memperbarui transkrip' : 'Masuk Production Data';
    s.latestSpeech = {text:transcript,receivedAt,label,tone:'valid'};
    renderLiveSpeech();
  }
  if (existing) {
    Object.assign(existing,row);
  } else {
    row.id = ++serial;
    const index = s.rows.findIndex(other => other.demo || other.receivedAt <= receivedAt);
    s.rows.splice(index === -1 ? s.rows.length : index,0,row);
  }
  if (s.settings.auto) exportDirty = true;
  if (s.page === 'data') {
    const current = $('.r-sheet-scroll');
    const focused = document.activeElement;
    const action = current.contains(focused) ? focused.dataset.action : '';
    const {scrollLeft,scrollTop} = current;
    $('.r-sheet').outerHTML = productionSheet(s);
    const sheet = $('.r-sheet-scroll');
    sheet.scrollTo(scrollLeft,scrollTop);
    if (action) sheet.querySelector('[data-action="' + action + '"]')?.focus({preventScroll:true});
    else if (focused === current) sheet.focus({preventScroll:true});
  } else if (s.page === 'dashboard' && !content.contains(document.activeElement)) {
    render();
  } else if (s.page === 'record' && s.selected === existing && !s.editingTranscript) {
    render();
  }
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

function go(page, { focus = true } = {}) {
  if (!Object.hasOwn(screens,page)) return;
  if (!capturePages.has(page)) monitor.stop();
  if (page !== 'record') s.editingTranscript = false;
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

function openRecord(id) {
  const row = byId(id);
  if (!row) return;
  s.recordBack = s.page;
  s.selected = row;
  s.editingTranscript = false;
  go('record');
}

function showTranscriptEditor(editing) {
  if (!s.selected || s.selected.demo) return;
  s.editingTranscript = editing;
  render();
  $(editing ? '[name=transcript]' : '[data-action=edit-transcript]')?.focus();
}

function saveTranscriptCorrection(form) {
  const row = s.selected;
  if (!s.canEdit || !row || row.demo || !s.editingTranscript) return;
  const transcript = formatRadioTranscript(new FormData(form).get('transcript'));
  if (!transcript) return popup('warning','Transkrip masih kosong','Masukkan ucapan yang benar.');
  const time = clock.format(row.receivedAt).replaceAll('.',':');
  const fields = liveProductionRecord(transcript,time);
  vocabulary.remember(row.site,row.language,fields,row.recognizedTranscript,transcript);
  Object.assign(row,fields,{transcript,corrected:true});
  if (s.latestSpeech?.receivedAt === row.receivedAt) {
    s.latestSpeech = {...s.latestSpeech,text:transcript,label:'Transkrip dikoreksi'};
  }
  if (s.settings.auto) exportDirty = true;
  showTranscriptEditor(false);
}

function readExport() {
  return { date:value('date'),site:value('site'),shift:value('shift'),format:value('format'),auto:$('[name=auto]').checked };
}
async function generateExport(entry, { download = false } = {}) {
  entry.error = '';
  if (entry.auto) renderAutomaticExport();
  try {
    const response = await request('export',{ format:entry.format, rows:entry.rows });
    const blob = await response.blob();
    const type = entry.format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (!blob.size || !blob.type.startsWith(type)) throw new Error('Format file yang diterima tidak sesuai.');
    entry.blob = blob;
    if (download) downloadFile(entry);
  } catch (error) {
    entry.error = error.message;
    if (!entry.auto) popup('danger','Export gagal',entry.error,
      [['Ulangi export',() => generateExport(entry,{download:true}),'refresh'],['Tutup',null]]);
  }
  if (entry.auto) renderAutomaticExport();
}

function renderAutomaticExport() {
  const panel = $('[data-auto-export]');
  if (panel) panel.innerHTML = automaticExport(s.autoExport);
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
  if (!rows.length || rows.length > 5000) return popup('warning','Cakupan export',
    rows.length ? 'Pilih filter dengan maksimal 5.000 baris.' : 'Belum ada data produksi untuk diunduh.');
  const name = s.exportName(scope,format);
  const stamp = timeNow().slice(0,5).replace(':','');
  const entry = {
    name:automatic ? name.replace('.'+format,'_'+stamp+'.'+format) : name, format,
    rows:rows.map(row => ({
      ...Object.fromEntries(PRODUCTION_COLUMNS.map(([field]) => [field,row[field]])),
      Valid:row.Valid, hasTranscript:Boolean(row.transcript),
    })),
    auto:automatic,
  };
  if (automatic) s.autoExport = entry;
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
function runHourlyExport() {
  if (!s.settings.auto) return;
  const scope = {...s.savedExport};
  const rows = s.exportRows(scope).map(row => ({...row}));
  const signature = JSON.stringify(rows.map(row => PRODUCTION_COLUMNS.map(([field]) => row[field])));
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
  popup('success','Pengaturan tersimpan',s.settings.auto ? 'Export otomatis setiap pergantian jam WIB selama halaman Radio Operations terbuka.' : 'Export manual tersedia melalui preview.');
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
  go('sources');
  popup('success','Sumber tersimpan','Konfigurasi ' + source.name + ' tersedia selama sesi ini.');
}
function saveSettings() {
  s.settings = {...s.settings,language:value('language'),format:value('defaultFormat')};
  s.export.format = s.savedExport.format = s.settings.format;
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
  if (target === 'export' && s.page !== 'export-preview') s.export = {...s.savedExport};
  go(target);
}

const viewOnly = new Set(['go','record','more-data','reset-filter','export-preview','sheet-download','download',
  'stop-microphone',
  'auto-download','check-source','play','pause','stop','close-dialog','logout']);

async function act(command, button) {
  const [action, argument] = command.split(':');
  if (!s.canEdit && !viewOnly.has(action)) return;
  switch (action) {
    case 'go': return navigate(argument);
    case 'record': return openRecord(argument);
    case 'edit-transcript': return showTranscriptEditor(true);
    case 'cancel-transcript-edit': return showTranscriptEditor(false);
    case 'more-data':
      s.rowLimit += 100;
      render();
      return $('[data-action=more-data]')?.focus();
    case 'reset-filter':
      s.filters = newFilters();
      render();
      return $('[data-form=record-filter] select')?.focus();
    case 'sheet-download': return exportBatch(s.filters,argument,{rows:s.filteredRows().filter(row => !row.demo)});
    case 'export-preview':
      s.export = readExport();
      return go('export-preview');
    case 'save-export': return saveExport();
    case 'download': return exportBatch(s.export,argument);
    case 'auto-download': if (s.autoExport?.blob) return downloadFile(s.autoExport); return;
    case 'auto-retry': if (s.autoExport?.error) return generateExport(s.autoExport); return;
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
        render();
        popup('success','Pengaturan direset','Pengaturan default sudah diterapkan.');
      },'refresh'],['Batal',null]]);
    case 'play':
    case 'pause':
    case 'stop': return playback(action,button);
    case 'stop-microphone': return monitor.stop();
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
  if (form.dataset.form === 'transcript-correction') return saveTranscriptCorrection(form);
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
  const form = target.closest('[data-form="live-filter"]');
  if (!form) return;
  s.live = formValues(form);
  render();
  $('[name="' + target.name + '"]')?.focus();
});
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
