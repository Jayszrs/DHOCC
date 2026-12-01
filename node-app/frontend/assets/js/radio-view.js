import { HEADERS, REQUIRED_FIELDS, SAMPLE_TRANSCRIPT, matchesAudioReference } from './radio-record.js';

const paths = {
  home:'M3 10 12 3l9 7v10H3zM9 20v-7h6v7', radio:'M4 9h16v11H4zM6 9l12-5M7 13h5m-5 4h5m4-2h1',
  upload:'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4', download:'M12 4v12m-5-5 5 5 5-5M4 17v4h16v-4',
  wave:'M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4', check:'m8 12 3 3 5-6M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  tick:'M4 12l5 5L20 6', close:'m6 6 12 12M18 6 6 18', alert:'M12 3 2 20h20zM12 9v4m0 3v1',
  left:'M20 12H4m6-6-6 6 6 6', right:'M4 12h16m-6-6 6 6-6 6', file:'M14 3H5v18h14V8zM14 3v5h5M8 13h8m-8 4h8',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 6 6', save:'M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-8h8v8',
  settings:'M4 6h16M7 12h10m-7 6h4', history:'M3 12a9 9 0 1 0 3-7M3 4v6h6m3-3v5l4 2', play:'m8 5 12 7-12 7z',
  pause:'M8 5v14m8-14v14', stop:'M6 6h12v12H6z', filter:'M3 5h18l-7 8v5l-4 2v-7z', edit:'m4 16-1 5 5-1L21 7l-4-4zm10-10 4 4',
  table:'M3 5h18v14H3zM3 10h18M3 15h18M9 10v9m6-9v9', refresh:'M20 10a8 8 0 0 0-14-5L3 8m0-5v5h5m-4 6a8 8 0 0 0 14 5l3-3m0 5v-5h-5',
  eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  logout:'M11 4H4v16h7m-2-8h12m-4-4 4 4-4 4', menu:'M4 6h16M4 12h16M4 18h16', plus:'M12 4v16M4 12h16',
  trash:'M4 7h16M7 7l1 13h8l1-13M9 7V4h6v3m-5 4v5m4-5v5', plug:'M6 8h12v4a6 6 0 0 1-12 0zm3 0V3m6 5V3m-3 15v4',
  volume:'M3 9h4l5-4v14l-5-4H3zm13 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10', mute:'M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5',
  info:'M12 11v6m0-10v1', question:'M9 8a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v1', calendar:'M4 6h16v14H4zM4 10h16M8 4v4m8-4v4',
};
export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);

function button(label, action, symbol, tone = '', disabled = false) {
  return `<button type="button" class="r-button ${tone}" data-action="${esc(action)}" ${disabled ? 'disabled' : ''}>${icon(symbol)}${esc(label)}</button>`;
}

function actions(...items) { return `<div class="r-actions">${items.join('')}</div>`; }
function go(label, page, symbol, tone, disabled) { return button(label, 'go:' + page, symbol, tone, disabled); }
function back(label, page) { return go(label, page, 'left'); }
function badge(label, tone = { Valid:'valid', Noise:'warning', Incomplete:'warning', Invalid:'invalid' }[label] ?? '') {
  return `<span class="r-badge ${tone}">${esc(label)}</span>`;
}
function heading(title, description, buttons = '') {
  return `<header class="r-heading"><div><h1 tabindex="-1">${esc(title)}</h1><p>${esc(description)}</p></div>${buttons}</header>`;
}
function card(title, body, klass = '') {
  return `<section class="r-card ${klass}"><h2>${esc(title)}</h2>${body}</section>`;
}
function notice(title, detail) {
  return `<div class="r-notice"><strong>${esc(title)}</strong><p>${esc(detail)}</p></div>`;
}
function metric(label, value, note) {
  return `<div class="r-card r-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(note)}</small></div>`;
}
function steps(labels, active) {
  return `<ol class="r-steps">${labels.map((label, index) => `<li ${index === active ? 'aria-current="step"' : ''} class="${index < active ? 'done' : ''}"><span>${index < active ? icon('tick') : index + 1}</span>${label}</li>`).join('')}</ol>`;
}
const dataSteps = active => steps(['Pilih file', 'Mapping kolom', 'Preview & validasi', 'Import selesai'], active);
const audioSteps = active => steps(['Pilih audio', 'Proses transkripsi', 'Review hasil'], active);
const options = (values, selected) => values.map(item => {
  const [value, label] = Array.isArray(item) ? item : [item, item];
  return `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`;
}).join('');
const select = (label, name, values, selected, attr = '') => `<label>${label}<select name="${name}" ${attr}>${options(values,selected)}</select></label>`;
const input = (label, name, value, type = 'text', attr = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attr}></label>`;
const empty = text => `<p class="r-empty">${esc(text)}</p>`;
const grid = (...items) => `<div class="r-grid">${items.join('')}</div>`;
const pair = (left, right, klass = '') => `<div class="r-pair ${klass}">${left}${right}</div>`;
const group = (...items) => `<div class="r-form">${items.join('')}</div>`;
const SITES = [['Site A','Site A'],['BCP','BCP'],['ACP','ACP'],['TMR','TMR']];
const SHIFTS = [['1','Shift 1'],['2','Shift 2']];
const FORMATS = [['xlsx','Excel (.xlsx)'],['csv','CSV (.csv)']];
const SOURCE_TYPES = ['DMR / Motorola','Analog VHF/UHF','SIP / RTP','PoC radio','Lainnya'];
const SOURCE_METHODS = ['Recording server','Audio stream','Audio interface','Provider API / SDK'];
const BACK = {
  dashboard: 'dashboard', live: 'live', review: 'review', data: 'data', history: 'history', 'audio-result': 'audio-result',
};
const formatDate = date => date ? new Intl.DateTimeFormat('id-ID', {
  day:'numeric', month:'short', year:'numeric', timeZone:'UTC',
}).format(new Date(date + 'T00:00:00Z')) : '';
const readonly = editable => editable ? '' : 'readonly';
const disabled = editable => editable ? '' : 'disabled';

function fields(row, editable) {
  return group(...REQUIRED_FIELDS.map(field =>
    input(field === 'Time' ? 'Time' : field, field, row[field], 'text',
      `maxlength="${field === 'Load' ? 6 : field === 'Time' ? 8 : 40}" ${readonly(editable)} ${field === 'Load' ? 'inputmode="numeric"' : ''}`)));
}
function table(rows, { preview = false, emptyText = 'Tidak ada record yang cocok.', klass = '', limit = 100 } = {}) {
  if (!rows.length) return empty(emptyText);
  return `<div class="r-table-wrap ${klass}" tabindex="0" role="region" aria-label="Tabel data radio"><table class="r-table"><thead><tr>
    ${HEADERS.map(field => `<th scope="col">${field}</th>`).join('')}
  </tr></thead><tbody>${rows.slice(0,limit).map(row => `<tr>${HEADERS.map(field => {
    const value = esc(row[field] || '—');
    if (field === 'Unit' && !preview) {
      return `<td><button class="r-link" type="button" data-action="record:${row.id}">${value}</button>${row.demo ? '<small>Contoh</small>' : ''}</td>`;
    }
    if (field === 'Valid') return `<td>${badge(row[field])}</td>`;
    return `<td>${field === 'Notifikasi' && row.duplicate ? 'Duplikat' : value}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div>
  ${rows.length > limit ? `<p class="r-caption">Menampilkan ${limit} dari ${rows.length} record.</p>` : ''}`;
}
function recordCards(rows) {
  return `<div class="r-record-cards">${rows.map(row => `<article class="r-record-mobile">
    <div><button type="button" class="r-link" data-action="record:${row.id}">${esc(row.Unit || 'Unit belum diisi')}</button>${badge(row.Valid)}</div>
    <p>${esc([row.EXC, row.Load && 'Load ' + row.Load, row.Material, row.Time].filter(Boolean).join(' · '))}</p>
  </article>`).join('')}</div>`;
}
function uploadZone(id, label, description, accept, editable, files, multiple = false) {
  return `<div class="r-drop" data-drop="${id}">${icon(multiple ? 'wave' : 'upload')}<strong>${label}</strong><p>${description}</p>
    <input class="sr-only" tabindex="-1" id="${id}" type="file" accept="${accept}" ${multiple ? 'multiple' : ''} ${disabled(editable)}>
    ${button(multiple ? 'Pilih file audio' : 'Pilih file', 'browse:' + id, 'upload', '', !editable)}
    <p role="status">${files.length ? esc(files.map(file => file.name).join(' · ')) : 'Belum ada file dipilih.'}</p>
  </div>`;
}
function recordFilters(s, queue = false) {
  const { date, site, shift, status, material, search } = s.filters;
  const materials = Array.from(new Set(s.rows.map(row => row.Material).filter(Boolean))).sort();
  return `<form class="r-filters" data-form="record-filter">
    ${!queue ? input('Tanggal','date',date,'date') : ''}
    ${!queue ? select('Site','site',[['','Semua site'], ...SITES],site) : ''}
    ${!queue ? select('Shift','shift',[['','Semua shift'], ...SHIFTS],shift) : ''}
    ${select('Status','status',[['','Semua status'], ...(queue ? ['Noise','Incomplete'] : ['Valid','Noise','Incomplete','Invalid'])],status)}
    ${!queue ? select('Material','material',[['','Semua material'], ...materials],material) : ''}
    ${input('Unit / EXC','search',search,'search','placeholder="Cari Unit / EXC"')}
    <button class="r-button" type="submit">${icon('filter')}Terapkan</button>
    ${button('Reset','reset-filter','refresh')}
  </form>`;
}
function statusRow(status, label, tone = '') {
  return `<div class="r-status-row">${badge(status,tone)}<span>${esc(label)}</span></div>`;
}
function player(url, isExample) {
  return `<div class="r-playback" data-playback>
    <audio src="${esc(url)}" preload="metadata"></audio>
    <div class="r-wave" aria-hidden="true">${Array.from({length:66}, (_, index) =>
      `<i style="--height:${12 + ((index * 13 + index * index * 3) % 37)}px"></i>`).join('')}</div>
    <div class="r-actions">
      ${button(isExample ? 'Play sample' : 'Putar audio', 'play', 'play')}
      ${button('Pause','pause','pause','',true)}${button('Stop','stop','stop','',true)}
      <output class="r-timer">00:00 / 00:00</output>
    </div>
    <p class="r-player-error" role="status" hidden>Rekaman tidak dapat diputar di browser ini.</p>
  </div>`;
}
function transmission(s, row, { review = false, canReview = true } = {}) {
  const fromSample = row.id === 1;
  const url = fromSample ? s.sample : s.audioRefs.get(row.id);
  return card(row.channel || 'Rekaman radio',
    `<div class="r-context">${badge(row.demo ? 'Data simulasi' : row.source)}${badge(row.Valid)}</div>
    <p>${esc(row.Unit || 'Unit belum diisi')} → Dispatcher</p>
    ${url ? player(url, fromSample) : empty('Rekaman sumber belum tersedia untuk record ini.')}
    <div class="r-transcript"><h3>Transkripsi</h3><p>${esc(fromSample ? SAMPLE_TRANSCRIPT : row.transcript || 'Tidak ada transkrip untuk record ini.')}</p>
    ${!review && canReview ? button('Review data','record:' + row.id,'edit','primary') : ''}</div>`);
}
function historyList(entries, compact = false) {
  const text = { 'Import Data':'Lihat hasil data', 'Import Audio':'Lihat hasil audio', 'Radio Batch':'Unduh audio', Export:'Export detail' };
  return entries.length ? entries.map(entry => `<div class="r-list-row">
    <div class="r-file-item">${icon(entry.type === 'Import Audio' ? 'wave' : 'file')}<div><strong>${esc(entry.name)}</strong>
      <small>${esc(entry.type)} · ${esc(entry.time)}${entry.demo ? ' · Contoh' : ''}</small></div></div>
    <div class="r-actions">${badge(entry.status, entry.status === 'Selesai' ? 'valid' : entry.status === 'Gagal' ? 'invalid' : '')}
    ${compact || entry.status === 'Diproses' ? '' : button(entry.type === 'Radio Batch' ? 'Unduh audio' : entry.status === 'Gagal' ? 'Ulangi export' : text[entry.type], 'history:' + entry.id, entry.status === 'Gagal' ? 'refresh' : 'eye')}</div>
  </div>`).join('') : empty('Belum ada file diproses dalam sesi ini.');
}
function templateLink() {
  return `<a class="r-button" href="/radio/template" download>${icon('table')}Template Excel</a>`;
}
function summaryCard(entry) {
  return `<div class="r-list-row"><div class="r-file-item">${icon('file')}<div><strong>${esc(entry.name)}</strong><small>${entry.total} baris diproses</small></div></div>
    ${badge('Import selesai','valid')}</div>`;
}

function dashboard(s) {
  const operational = s.rows.filter(row => !row.demo);
  const isDemo = !operational.length;
  const records = isDemo ? s.rows : operational;
  const rows = records.slice(0,2);
  const valid = records.filter(row => row.Valid === 'Valid').length;
  const review = records.filter(row => ['Noise','Incomplete'].includes(row.Valid)).length;
  const dates = new Set(records.map(row => row.date));
  const sites = new Set(records.map(row => row.site));
  const shifts = new Set(records.map(row => row.shift));
  const dateLabel = dates.size === 1 ? formatDate(rows[0].date) : 'Semua tanggal sesi';
  const siteLabel = sites.size === 1 ? rows[0].site : 'Semua site';
  const shiftLabel = shifts.size === 1 ? 'Shift ' + rows[0].shift : 'Semua shift';
  const chart = Array.from({length:12}, (_, index) => {
    const first = index * 2;
    const hour = String(first).padStart(2,'0');
    const count = records.filter(row => row.Time && Math.floor(Number(row.Time.slice(0,2)) / 2) === index).length;
    return [hour, count];
  });
  const peak = Math.max(...chart.map(([,count]) => count), 1);
  return `<div class="r-dashboard">
  ${heading('Radio Operations','Monitor komunikasi radio & pencatatan produksi otomatis.',actions(
    go('Live Radio','live','radio','primary'),go('Export Excel','export','download')))}
  <div class="r-shortcuts">${actions(go('Import data','upload','upload','soft',!s.canEdit),go('Import audio','audio','wave','soft',!s.canEdit))}</div>
  <div class="r-context">${badge('Gateway offline','warning')}<span>${esc([siteLabel,shiftLabel,dateLabel].join(' · '))}</span>${badge(isDemo ? 'Data simulasi' : 'Data sesi')}</div>
  ${grid(
    metric('Transmisi',records.length,'Record sesi'), metric('Data valid',valid, Math.round(valid * 100 / (records.length || 1)) + '% dari total'),
    metric('Perlu validasi',review,'Noise / incomplete'), metric('Gagal / invalid',records.length - valid - review,'Ditahan'),
  )}
  ${pair(
    card('Aktivitas transmisi',`<p>00:00 – 23:59 · Record sesi per dua jam</p><div class="r-chart" role="img"
      aria-label="${chart.map(([hour,count]) => hour + ':00 ' + count + ' record').join(', ')}">
      ${chart.map(([hour,count]) => `<div title="${hour}:00 · ${count} record"><span class="${count === peak ? 'peak' : ''}" style="--bar:${count / peak * 100}%"></span><small>${hour}</small></div>`).join('')}</div>`),
    card('Status sistem',statusRow('Offline', 'Radio gateway', 'warning') + statusRow('Manual', 'Audio capture') +
      statusRow(s.provider ? 'Provider' : 'Di browser', 'Transkripsi file', 'valid') +
      statusRow(s.settings.auto ? 'Aktif di sesi' : 'Manual', 'Export', s.settings.auto ? 'valid' : '') +
      go('Radio Sources','sources','radio')),
    'r-dashboard-overview',
  )}
  <div class="r-section-head"><h2>Data produksi terbaru</h2>${go('Lihat semua data','data','filter')}</div>
  <div class="r-card r-desktop-records">${table(rows,{limit:2})}</div>
  <h2 class="r-mobile-records-title">Transmisi terbaru</h2>
  ${recordCards(rows.slice(0,2))}
  <div class="r-mobile-records-actions">${go('Buka Live Radio','live','radio','primary')}${go('Radio Sources','sources','radio')}</div>
  </div>`;
}

function liveInput(s) {
  return `<section class="r-card r-live-input" aria-labelledby="r-live-input-title" data-live-input>
    <div class="r-live-input-header">
      <div class="r-live-input-symbol">${icon('wave')}</div>
      <div><h2 id="r-live-input-title">Audio langsung</h2>
        <p>Pantau suara driver dari receiver yang terhubung ke perangkat ini.</p></div>
      <span class="r-badge" data-monitor-status>Siap</span>
    </div>
    <div class="r-live-input-controls">
      <label class="r-field">Input audio<select data-monitor-device><option value="">Input bawaan perangkat</option></select></label>
      <div class="r-actions">
        <button type="button" class="r-button primary" data-monitor-toggle>${icon('play')}<span>Dengarkan langsung</span></button>
        <button type="button" class="r-button" data-monitor-sound hidden>${icon('volume')}<span>Bisukan</span></button>
      </div>
    </div>
    <p class="r-live-input-message" data-monitor-message role="status"></p>
    <section class="r-live-speech" aria-labelledby="r-live-speech-title">
      <div class="r-live-speech-heading"><strong id="r-live-speech-title">Transkripsi langsung</strong>
        ${s.canEdit ? '<span class="r-badge" data-speech-status>Siap</span>' : '<span class="r-badge">Akses lihat</span>'}
      </div>
      ${s.canEdit ? `<p data-speech-message role="status">Klik Dengarkan langsung untuk mulai transkripsi.</p>
        <div class="r-actions" data-speech-install hidden>${button('Siapkan transkripsi','speech-install','download','soft')}</div>
        <p class="r-live-speech-text" data-speech-empty>Belum ada teks dari radio.</p>
        <p class="r-live-speech-text" data-speech-interim hidden></p>
        <div data-speech-latest hidden>
          <p class="r-live-speech-text" data-speech-final></p>
          <div class="r-actions"><span class="r-badge" data-speech-result role="status"></span>
            <span data-speech-review hidden>${button('Koreksi hasil','speech-review','edit')}</span>
            ${go('Production Data','data','table')}${go('Validation Queue','review','check')}</div>
        </div>` : '<p>Transkripsi tersedia untuk akun dengan akses edit.</p>'}
    </section>
    <div class="r-noise-panel">
      <div class="r-live-speech-heading"><strong>Anti-noise radio</strong><span class="r-badge">Built-in</span></div>
      <label class="r-field">Profil audio<select data-noise-preset>
        <option value="mic">HT dekat mikrofon (disarankan)</option>
        <option value="strong">Lingkungan ramai</option><option value="line">Kabel / USB line-in</option><option value="raw">Raw / pembanding</option>
      </select></label>
      <div class="r-noise-meter-row"><label for="r-noise-meter">Level input</label><meter id="r-noise-meter" data-noise-meter min="0" max="60" low="12" high="48" optimum="36" value="0"></meter><span data-noise-level>— dBFS</span></div>
      <p data-noise-status role="status" class="r-noise-status"></p>
      <p class="r-noise-hint">Monitor mulai dibisukan untuk mencegah feedback. Gunakan headset jika ingin memutar suara. Hentikan audio untuk mengganti profil.</p>
    </div>
    ${s.canEdit ? `<div class="r-noise-panel r-hourly-panel">
      <div class="r-live-speech-heading"><strong>Mode pemrosesan radio</strong><span class="r-badge">Per jam</span></div>
      <label class="r-field">Transkripsi<select data-processing-mode>
        <option value="live">Langsung · export otomatis per jam</option><option value="hourly">Rekam · transkripsi per jam</option>
      </select></label>
      <p data-hourly-status role="status">Pilih mode dan mulai dengarkan radio.</p>
      <p class="r-noise-hint">Mode rekam memproses pada pergantian jam WIB. Berhenti lebih awal memproses batch parsial. Audio dan hasil hanya tersimpan selama halaman DHOCC terbuka. Pastikan perekaman diizinkan perusahaan.</p>
      <div class="r-actions">${go('File History','history','history')}${go('Atur export','export','settings')}</div>
    </div>` : ''}
  </section>`;
}

function liveRows(s) {
  return s.rows.filter(row => (!s.live.site || row.site === s.live.site) &&
    (!s.live.shift || row.shift === s.live.shift) && (!s.live.channel || row.channel === s.live.channel));
}

export function liveResults(s) {
  const rows = liveRows(s);
  const row = rows[0];
  return `<div class="r-context">${badge('Gateway jaringan offline','warning')}${row ? badge(row.demo ? 'Data simulasi' : row.source) : ''}
      <span>Transmisi dan hasil ekstraksi.</span></div>` +
    (row ? pair(transmission(s,row),card(row.demo || row.transcript ? 'Hasil ekstraksi' : 'Data produksi',fields(row,false) +
      `<p class="r-spacer">${badge(row.Valid)}</p><p>${row.Valid === 'Valid' ? 'Record telah lolos validasi.' : 'Data menunggu validasi dispatcher.'}</p>`),'r-live-pair')
      : empty('Belum ada transmisi untuk filter ini. Pilih channel lain atau mulai dengarkan receiver.')) +
    card('Transmisi terbaru',table(rows,{limit:8}));
}

function live(s) {
  const channels = [...new Set(s.rows.map(record => record.channel).filter(Boolean))];
  return heading('Live Radio Monitoring','Audio, transkripsi, dan hasil ekstraksi dalam satu layar.',
    actions(go('Validation Queue','review','check'),go('Radio Sources','sources','radio'))) +
    liveInput(s) +
    actions(go('Import audio','audio','wave','soft',!s.canEdit)) +
    `<form class="r-filters r-live-filters" data-form="live-filter">${select('Site','site',[['','Semua site'], ...SITES],s.live.site)}
      ${select('Channel radio','channel',[['','Semua channel'], ...channels],s.live.channel)}
      ${select('Shift','shift',[['','Semua shift'], ...SHIFTS],s.live.shift)}</form>` +
    `<div data-live-results>${liveResults(s)}</div>`;
}

function review(s) {
  const rows = s.filteredRows();
  return heading('Validation Queue','Periksa data yang belum lolos validasi sebelum masuk ke file produksi.',
    actions(button('Review record', rows.length ? 'record:' + rows[0].id : 'go:review','edit','primary',!rows.length))) +
    card('Antrean validasi',recordFilters(s,true) + table(rows, {emptyText:'Antrean kosong untuk filter ini.'})) +
    notice('Aturan validasi','Cocokkan rekaman asli dengan Unit, EXC, Load, Material dan Time. Periksa field yang kurang jelas sebelum menyimpan.');
}

function reviewRecord(s) {
  const row = s.selected;
  return heading('Review Transmisi',
    [row.Unit || 'Unit belum diisi',row.channel,row.source, row.demo && 'Data simulasi'].filter(Boolean).join(' · '),
    actions(back('Kembali', BACK[s.recordBack] || 'review'))) +
    pair(transmission(s,row,{review:true}), card('Koreksi data produksi',fields(row,s.canEdit) +
      `<p class="r-caption">Isi Time dengan format HH:MM atau HH:MM:SS.</p>
      ${s.canEdit && row.source === 'Live Radio' ? '<p class="r-caption">Periksa kode Unit dan EXC sebelum menyimpan. Kode yang divalidasi menjadi petunjuk untuk transkripsi berikutnya di browser ini.</p>' : ''}
      ${actions(button('Simpan & validasi','validate','save','primary',!s.canEdit),
        button('Tandai invalid','invalidate','close','danger',!s.canEdit),
        button('Data kurang','mark-incomplete','alert','',!s.canEdit))}`),'r-live-pair');
}

function production(s) {
  return heading('Production Data','Hasil radio dalam format siap digunakan di Excel dan CSV.',actions(
    go('Import data','upload','upload','soft',!s.canEdit),button('Export Excel','format:xlsx','table','primary'),
    button('Export CSV','format:csv','file'))) +
    card('Data produksi', recordFilters(s) + table(s.filteredRows(),{limit:s.rowLimit}) +
      (s.filteredRows().length > s.rowLimit ? actions(button('Tampilkan lebih banyak','more-data','table')) : '')) +
    notice('Aturan output','Hanya record valid dari data operasional yang masuk file produksi. Contoh, Noise, dan data belum lengkap tetap ditampilkan untuk ditinjau.');
}

function importCenter(s) {
  const tile = (title, symbol, detail, formats, buttons) => `<section class="r-card r-import-tile">
    ${icon(symbol)}<h2>${title}</h2><p>${detail}</p>${badge(formats)}<div class="r-stack">${buttons}</div></section>`;
  return heading('Import Center','Masukkan data produksi lama atau rekaman radio untuk diproses.',actions(go('File History','history','history'))) +
    pair(
      tile('Import Data','file','Impor laporan produksi dari Excel atau CSV. Petakan kolom, periksa field dan cek duplikasi.','XLSX · CSV',
        go('Import data','upload','upload','primary',!s.canEdit) + templateLink()),
      tile('Import Audio Radio','wave','Upload rekaman radio, transkripsikan, dan periksa hasil ekstraksi data produksi.','WAV · MP3 · M4A · OGG',
        go('Import audio','audio','wave','primary',!s.canEdit)),
      'r-equal',
    ) + notice('Semua jalur masuk menggunakan validasi yang sama','Data valid tersedia untuk export. Noise atau data belum lengkap masuk ke antrean review.') +
    card('Import terakhir',historyList(s.history.filter(entry => entry.type !== 'Export').slice(0,2),true) + go('File History','history','history'));
}

function dataUpload(s) {
  return heading('Import Data · Pilih file','Tahap 1 dari 4 · Excel atau CSV.',actions(back('Kembali ke Import Center','import'))) + dataSteps(0) +
    pair(
      card('Upload Excel atau CSV',uploadZone('radio-file','Tarik file Excel / CSV ke sini',
        '.xlsx, .csv · maks. ' + s.uploadLimit + ' MB · 1.000 baris pada sheet pertama',
        '.xlsx,.csv',s.canEdit,s.dataFile ? [s.dataFile] : []) + actions(
          button('Pilih contoh Excel','sample:xlsx','table','',!s.canEdit),button('Pilih contoh CSV','sample:csv','file','',!s.canEdit))),
      card('Pengaturan data',group(
        select('Site','site',SITES,s.dataMeta.site,disabled(s.canEdit)),select('Shift','shift',SHIFTS,s.dataMeta.shift,disabled(s.canEdit)),
        input('Tanggal produksi','date',s.dataMeta.date,'date',readonly(s.canEdit)),input('Mode','mode','Tambah data baru','text','readonly')) +
        actions(button('Lanjut mapping','parse','right','primary',!s.canEdit))), 'r-equal') +
    notice('Pastikan format data sesuai','Gunakan header pada baris pertama. Kolom Time menggunakan waktu kerja yang tercatat di file.');
}

function mapping(s) {
  const { headers, rows, name, sheet } = s.upload;
  return heading('Import Data · Mapping kolom','Tahap 2 dari 4 · Cocokkan kolom sumber dengan skema produksi.') + dataSteps(1) +
    pair(card('Mapping kolom',`<p>${headers.length} kolom terdeteksi. Petakan setiap field wajib ke satu kolom sumber.</p>${group(...HEADERS.map(field =>
      select(field + (REQUIRED_FIELDS.includes(field) ? ' *' : ''),field,[['','Tidak dipetakan'], ...headers.map((header,index) =>
        [index,header ? header + ' (kolom ' + (index + 1) + ')' : 'Kolom ' + (index + 1)])],s.mapping[field])))}
      ${actions(button('Preview data','data-preview','eye','primary'),back('Kembali ke upload','upload'))}`),
    card('File source',`<p>${esc(name)} · ${esc(sheet)}</p><h3>Contoh nilai</h3><p>${esc(rows[0].filter(Boolean).join(' · '))}</p>
      ${s.upload.demo ? notice('Data simulasi','Record contoh hanya untuk mencoba alur dan dikecualikan dari export produksi.') : ''}`), 'r-wide-left');
}

function batchStats(data) {
  return grid(metric('Baris',data.total,'Total'),metric('Valid',data.valid,'Siap export'),
    metric('Perlu review',data.review,'Antrean validasi'),metric('Duplikat',data.duplicates,'Dilewati'));
}
function dataPreview(s) {
  const entry = s.dataSummary(s.pending);
  return heading('Import Data · Preview & validasi','Tahap 3 dari 4 · Periksa hasil sebelum menyimpan.') + dataSteps(2) + batchStats(entry) +
    card('Preview data',table(s.pending,{preview:true,limit:50})) +
    notice('Cakupan import',`${entry.review} record masuk antrean review. ${entry.duplicates} duplikat dilewati.${s.upload.demo ? ' Batch ini adalah data simulasi.' : ''}`) +
    actions(back('Kembali mapping','mapping'),button('Konfirmasi import','confirm-import','check','primary'),button('Batalkan import','cancel-import','close'));
}
function dataResult(s) {
  const entry = s.dataResult;
  return heading('Import Data · Selesai','Tahap 4 dari 4 · Ringkasan batch import.',actions(go('File History','history','history'))) + dataSteps(3) +
    pair(card('Import berhasil',summaryCard(entry) + batchStats(entry) + actions(go('Lihat data produksi','data','table','primary'),
        go('Lihat antrean review','review','check'))),
      card('Export',`<p>${entry.demo ? 'Data contoh dikecualikan dari export produksi.' :
        'Record valid tersedia di Export Center. Record yang perlu diperiksa menunggu validasi.'}</p>${actions(go('Buka Export Center','export','download'),
        button('Import lagi','restart-import','upload'))}`), 'r-wide-left');
}

function audioUpload(s) {
  return heading('Import Audio Radio','Upload satu atau beberapa rekaman radio.',actions(back('Kembali ke Import Center','import'),go('File History','history','history'))) +
    audioSteps(0) + pair(card('Upload rekaman radio',uploadZone('radio-audio','Tarik file audio ke sini',
      'WAV, MP3, M4A, OGG, WebM, FLAC · maks. '+s.uploadLimit+' MB per file · 10 file',
      '.wav,.mp3,.m4a,.ogg,.webm,.flac',s.canEdit,s.audioFiles.flatMap(item => item.file ? [item.file] : []),true) + actions(button('Pilih contoh audio','sample:audio','wave','',!s.canEdit))),
      card('Metadata batch',group(select('Site','site',SITES,s.audioMeta.site,disabled(s.canEdit)),
        select('Shift','shift',SHIFTS,s.audioMeta.shift,disabled(s.canEdit)),input('Tanggal produksi','date',s.audioMeta.date,'date',readonly(s.canEdit)),
        input('Channel / talkgroup','channel',s.audioMeta.channel,'text','maxlength="80" '+readonly(s.canEdit))) +
        `<p>${s.provider ? 'Rekaman dikirim ke provider transkripsi yang dikonfigurasi setelah konfirmasi.' :
          'Rekaman ditranskripsi di browser. Rekaman operasional membutuhkan unduhan model sekitar 250 MB pada penggunaan pertama.'}</p>${actions(
          button('Mulai transkripsi','transcribe','wave','primary',!s.canEdit),
          button('Tulis transkrip sendiri','manual-audio','edit','',!s.canEdit))}`),'r-equal');
}
function audioProcessing(s) {
  return heading('Import Audio · Processing',s.processing.name,actions(button('Batalkan transkripsi','cancel-transcribe','close'))) + audioSteps(1) +
    card('Transkripsi batch',`<p data-transcribe-count role="status">${s.processing.done} dari ${s.processing.total} file selesai diproses.</p>
      <p data-transcribe-stage></p>
      <progress class="r-progress" value="${s.processing.done}" max="${s.processing.total}"></progress>`) +
    notice('Periksa hasil transkripsi','Field yang tidak terdeteksi dapat diperbaiki pada langkah berikutnya.');
}
function audioResult(s) {
  const entry = s.audioCurrent;
  const index = s.audioIndex;
  const missingCodes = ['Unit','EXC'].filter(field => !entry.fields[field]);
  const verified = matchesAudioReference(entry.fields,entry.reference);
  const label = entry.saved ? 'Tersimpan' : verified ? 'Contoh terverifikasi' : 'Perlu review';
  const detail = verified ? 'Field cocok dengan naskah rekaman contoh DH. Record dikecualikan dari ekspor produksi.' :
    missingCodes.length ? missingCodes.join(' dan ') + ' belum terbaca lengkap. Dengarkan bagian yang menyebutkan kode, lalu isi field yang perlu dikoreksi.' :
    'Periksa field, lalu simpan hasil audio ke antrean review.';
  return heading('Import Audio · Hasil transkripsi',s.audioFiles.length + ' file · ' + (index + 1) + ' dari ' + s.audioFiles.length,
    actions(back('Kembali ke upload','audio'),go('File History','history','history'))) + audioSteps(2) +
    pair(card('Rekaman & transkrip',`<div class="r-context"><strong>${esc(entry.file?.name || 'Transkrip manual')}</strong>
      ${badge(label, entry.saved || verified ? 'valid' : 'warning')}</div>
      ${entry.error ? notice('Transkripsi gagal',entry.error) : ''}
      ${entry.url ? player(entry.url,entry.demo) : ''}
      <label class="r-field">Teks transkripsi<textarea name="transcript" rows="5" maxlength="10000" ${readonly(!entry.saved && s.canEdit)}>${esc(entry.text)}</textarea></label>
      ${actions(button('Ekstrak field','extract','wave','',entry.saved || !s.canEdit))}`),
    card('Review hasil ekstraksi',fields(entry.fields,!entry.saved && s.canEdit) +
      `<p class="r-caption">${detail}</p>
      ${actions(button('Simpan hasil audio','save-audio','save','primary',entry.saved || !s.canEdit),
        entry.recordId ? button('Review hasil','record:' + entry.recordId,'edit') : '',
        button('File sebelumnya','audio-prev','left','',index <= 0),
        button('File berikutnya','audio-next','right','',index >= s.audioFiles.length - 1),
        go('Antrean review','review','check'))}`), 'r-live-pair');
}

function exportSetup(s) {
  const { date, site, shift, format, auto } = s.export;
  return heading('Export Center','Siapkan file produksi Excel atau CSV dan lihat riwayat ekspor.',actions(go('File History','history','history'))) +
    pair(card('Scope data',group(input('Tanggal produksi','date',date,'date'),
      select('Site','site',[['','Semua site'], ...SITES],site),select('Shift','shift',[['','Semua shift'],...SHIFTS],shift),
      select('Format','format',FORMATS,format),input('Validasi','status','Valid saja','text','readonly')) +
      actions(button('Preview export','export-preview','eye','primary'))),
    card('Export otomatis',`<label class="r-check"><input type="checkbox" name="auto" ${auto ? 'checked' : ''} ${disabled(s.canEdit)}>Buat file otomatis setiap pergantian jam WIB</label>
      <p>File dibuat jika ada perubahan record valid, maksimal satu kali per jam, selama workspace terbuka. Unduh dari File History. Export manual tetap tersedia.</p>
      ${actions(button('Simpan pengaturan','save-export','save','',!s.canEdit))}`),'r-equal') +
    notice('Data siap export','Hanya record valid dalam cakupan terpilih yang masuk file produksi. Batas per file 5.000 record.') +
    card('Riwayat export',historyList(s.history.filter(entry => entry.type === 'Export').slice(0,5)));
}
function exportPreview(s) {
  const scope = s.export;
  const rows = s.exportRows(scope);
  const oversized = rows.length > 5000;
  const scopeText = [scope.date ? formatDate(scope.date) : 'Semua tanggal',scope.site || 'Semua site',
    scope.shift ? 'Shift ' + scope.shift : 'Semua shift'].join(' · ');
  return heading('Export Data · Preview','Pastikan cakupan dan isi sebelum menghasilkan file.',actions(back('Kembali pengaturan','export'))) +
    notice(rows.length + ' record valid siap diexport',scopeText) +
    pair(card('Preview data', table(rows,{preview:true,limit:30,emptyText:'Tidak ada data valid operasional dalam cakupan ini.'})),
      card('File output',`<p>${esc(s.exportName(scope,scope.format))}</p>
        ${oversized ? notice('Cakupan terlalu besar','Pilih tanggal atau shift untuk membatasi export hingga 5.000 record.') : ''}
        <div class="r-stack">${button('Konfirmasi export Excel','download:xlsx','table',scope.format==='xlsx' ? 'primary' : '',!rows.length || oversized)}
        ${button('Konfirmasi export CSV','download:csv','file',scope.format==='csv' ? 'primary' : '',!rows.length || oversized)}</div>`),'r-wide-left');
}
function sources(s) {
  const configCards = s.sources.map(source => card(source.name,
    `<div class="r-context">${badge('Offline','warning')} <span>${esc(source.type)} · ${esc(source.method)}</span></div>
    <p>${esc(source.channel || 'Channel belum diisi')}${source.example ? ' · Referensi konfigurasi' : ''}</p>
    ${actions(button('Uji koneksi','check-source:' + source.id,'plug'),
      button('Edit source','edit-source:' + source.id,'edit','',!s.canEdit),
      button('Hapus','remove-source:' + source.id,'trash','danger',!s.canEdit))}`));
  return heading('Radio Sources','Kelola input lintas tipe menggunakan gateway atau interface yang sesuai.',
    actions(go('Tambah sumber','add-source','plus','primary',!s.canEdit))) +
    (configCards.length ? `<div class="r-pair r-equal">${configCards.join('')}</div>` : empty('Belum ada sumber. Tambah konfigurasi untuk memulai.')) +
    notice('Radio multi-vendor','Akses audio, Radio ID, talkgroup, dan timestamp bergantung pada perangkat, lisensi, serta dukungan vendor.');
}
function sourceForm(s) {
  const source = s.sourceDraft;
  return heading(source.id ? 'Edit Sumber Radio' : 'Tambah Sumber Radio','Siapkan akses audio yang didukung perangkat.',
    actions(back('Kembali ke Radio Sources','sources'))) +
    pair(card('Konfigurasi sumber',group(
      input('Nama sumber','name',source.name,'text','maxlength="100" placeholder="Gateway Site A"'),
      select('Tipe radio','type',SOURCE_TYPES,source.type),
      select('Metode input','method',SOURCE_METHODS,source.method),
      input('Endpoint / path','endpoint',source.endpoint,'text','maxlength="260" placeholder="Alamat gateway atau folder audio"'),
      input('Talkgroup / Channel','channel',source.channel,'text','maxlength="80" placeholder="CH 01 / Hauling"')) +
      actions(button('Uji koneksi','check-source-form','plug'),button('Simpan sumber','save-source','save','primary'))),
    card('Petunjuk koneksi',`<ol class="r-guide"><li>Pastikan akses audio dari gateway atau vendor tersedia.</li>
      <li>Catat endpoint dan channel dari pengelola perangkat.</li><li>Simpan konfigurasi sumber.</li></ol>
      <p>Daftar ini tersimpan selama sesi browser. Pemeriksaan koneksi aktual memerlukan gateway yang terhubung ke aplikasi.</p>`),'r-wide-left');
}
function history(s) {
  const rows = s.history.filter(entry => !s.historyFilter || entry.type === s.historyFilter);
  return heading('File History','Pantau import Excel/CSV, rekaman audio, dan export.') +
    card('Riwayat file',`<form class="r-filters" data-form="history-filter">
      ${select('Jenis file','kind',[['','Semua file'],'Import Data','Import Audio','Radio Batch','Export'],s.historyFilter)}</form>${historyList(rows)}`);
}
function audit(s) {
  const users = [...new Set(s.audit.map(entry => entry.user))];
  const rows = s.audit.filter(entry => (!s.auditFilter.kind || entry.kind === s.auditFilter.kind) &&
    (!s.auditFilter.user || entry.user === s.auditFilter.user) && (!s.auditFilter.date || entry.date === s.auditFilter.date));
  return heading('Audit Log','Riwayat impor, validasi, konfigurasi dan ekspor selama sesi ini.') +
    card('Aktivitas sistem & dispatcher',`<form class="r-filters" data-form="audit-filter">
      ${input('Tanggal','date',s.auditFilter.date,'date')}
      @{select('Aktivitas','kind',[['','Semua aktivitas'],'Live Radio','Import','Validasi','Export','Pengaturan','Sumber'],s.auditFilter.kind)}
      ${select('Pengguna','user',[['','Semua pengguna'], ...users],s.auditFilter.user)}
      </form>${rows.length ? rows.map(entry => `<div class="r-list-row"><div><strong>${esc(entry.message)}</strong>
        <small>${esc(entry.user)} · ${entry.kind}</small></div><time>${esc(entry.time)}</time></div>`).join('') :
        empty('Belum ada aktivitas yang cocok.') }`);
}
function settings(s) {
  return heading('Settings','Pengaturan transkripsi, validasi, dan output produksi.') +
    pair(card('AI & validasi',group(
      select('Bahasa transkripsi','language',[['id','Bahasa Indonesia'],['en','English']],s.settings.language,disabled(s.canEdit)),
      input('Penanganan audio tidak jelas','quality','Review manual','text','readonly'),
      input('Field wajib','required','Unit, EXC, Load, Material, Time','text','readonly'),
      input('Zona waktu','zone','WIB (Asia/Jakarta)','text','readonly')) +
      actions(button('Uji koneksi STT','test-provider','plug','',!s.canEdit))),
    card('Data & export',group(select('Format default','defaultFormat',FORMATS,s.settings.format,disabled(s.canEdit))) +
      `<p>Atur cakupan dan pembuatan file otomatis di Export Center.</p>${actions(go('Pengaturan export','export','settings'))}`),'r-equal') +
    actions(button('Simpan pengaturan','save-settings','save','primary',!s.canEdit),
      button('Reset pengaturan','reset-settings','refresh','',!s.canEdit));
}

export const screens = {
  dashboard, live, review, record:reviewRecord, data:production, import:importCenter, upload:dataUpload, mapping,
  'data-preview':dataPreview, 'data-result':dataResult, audio:audioUpload, 'audio-processing':audioProcessing,
  'audio-result':audioResult, export:exportSetup, 'export-preview':exportPreview, sources, 'add-source':sourceForm,
  history, audit, settings,
};

export const topLevel = {
  upload:'import', mapping:'import', 'data-preview':'import', 'data-result':'import',
  audio:'import','audio-processing':'import','audio-result':'import',record:'review',
  'export-preview':'export','add-source':'sources',
};
