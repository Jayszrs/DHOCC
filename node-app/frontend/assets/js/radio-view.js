import { PRODUCTION_COLUMNS, RADIO_SITES, SAMPLE_TRANSCRIPT, productionTime } from './radio-record.js';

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
const SHIFTS = [['1','Shift 1'],['2','Shift 2']];
const FORMATS = [['xlsx','Excel (.xlsx)'],['csv','CSV (.csv)']];
const SOURCE_TYPES = ['DMR / Motorola','Analog VHF/UHF','SIP / RTP','PoC radio','Lainnya'];
const SOURCE_METHODS = ['Recording server','Audio stream','Audio interface','Provider API / SDK'];
const formatDate = date => date ? new Intl.DateTimeFormat('id-ID', {
  day:'numeric', month:'short', year:'numeric', timeZone:'UTC',
}).format(new Date(date + 'T00:00:00Z')) : '';
const disabled = editable => editable ? '' : 'disabled';
const STATUS_COLUMNS = [['Valid','Valid'],['Notifikasi','Notifikasi']];
const sheetValue = (row,field) => field === 'Time' ? productionTime(row.Time) : row[field];

function fields(row) {
  return group(...PRODUCTION_COLUMNS.map(([field,label]) => input(label,field,sheetValue(row,field),'text','readonly')));
}
function table(rows, { preview = false, emptyText = 'Tidak ada record yang cocok.', limit = 100 } = {}) {
  if (!rows.length) return empty(emptyText);
  const columns = preview ? PRODUCTION_COLUMNS : [...PRODUCTION_COLUMNS, ...STATUS_COLUMNS];
  return `<div class="r-table-wrap" tabindex="0" role="region" aria-label="Tabel data radio"><table class="r-table"><thead><tr>
    ${columns.map(([,label]) => `<th scope="col">${label}</th>`).join('')}
  </tr></thead><tbody>${rows.slice(0,limit).map(row => `<tr>${columns.map(([field]) => {
    const value = esc(sheetValue(row,field) || (preview ? '' : '—'));
    if (field === 'Unit' && !preview) {
      return `<td><button class="r-link" type="button" data-action="record:${row.id}">${value}</button>${row.demo ? '<small>Contoh</small>' : ''}</td>`;
    }
    if (field === 'Valid') return `<td>${badge(row[field])}</td>`;
    return `<td>${value}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div>
  ${rows.length > limit ? `<p class="r-caption">Menampilkan ${limit} dari ${rows.length} record.</p>` : ''}`;
}
function recordCards(rows) {
  return `<div class="r-record-cards">${rows.map(row => `<article class="r-record-mobile">
    <div><button type="button" class="r-link" data-action="record:${row.id}">${esc(row.Unit || 'Unit belum diisi')}</button>${badge(row.Valid)}</div>
    <p>${esc([productionTime(row.Time), row.EXC, row.Load && row.Load + ' ritasi', row.Material].filter(Boolean).join(' · '))}</p>
  </article>`).join('')}</div>`;
}
function recordFilters(s) {
  const { date, site, shift, status, material, search } = s.filters;
  const materials = [...new Set(s.records().map(row => row.Material).filter(Boolean))].sort();
  return `<form class="r-filters" data-form="record-filter">
    ${input('Tanggal','date',date,'date')}
    ${select('Site','site',[['','Semua site'], ...RADIO_SITES],site)}
    ${select('Shift','shift',[['','Semua shift'], ...SHIFTS],shift)}
    ${select('Status','status',[['','Semua status'],'Valid','Noise','Incomplete'],status)}
    ${select('Material','material',[['','Semua material'], ...materials],material)}
    ${input('DT / Unit, Loading EXA, atau Transkrip','search',search,'search','placeholder="Cari unit atau ucapan"')}
    ${actions(`<button class="r-button" type="submit">${icon('filter')}Terapkan</button>`,button('Reset','reset-filter','refresh'))}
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
function transmission(s, row, allowCorrection = false) {
  const fromSample = row.demo && row.id === 1;
  const details = [row.site, 'Shift ' + row.shift, formatDate(row.date)].join(' · ');
  const canCorrect = allowCorrection && s.canEdit && !row.demo;
  const transcript = fromSample ? SAMPLE_TRANSCRIPT : row.transcript;
  return card(row.channel || 'Transmisi radio',
    `<div class="r-context">${badge(row.demo ? 'Data simulasi' : row.source)}<span>${esc(details)}</span></div>
    ${fromSample ? player(s.sample, true) : ''}
    <div class="r-transcript"><h3>Transkrip</h3>${row.corrected ? badge('Dikoreksi','valid') : ''}
    ${canCorrect && s.editingTranscript ? `<form class="r-correction" data-form="transcript-correction">
      <label class="r-field">Ucapan yang benar<textarea name="transcript" rows="4" required maxlength="10000">${esc(transcript)}</textarea></label>
      <small>Koreksi membantu transkripsi berikutnya di browser ini.</small>
      ${actions(`<button class="r-button primary" type="submit">${icon('save')}Simpan koreksi</button>`,
        button('Batal','cancel-transcript-edit','close'))}
    </form>` : `<p>${esc(transcript || 'Belum ada transkrip untuk baris ini.')}</p>
      ${canCorrect ? actions(button('Koreksi transkrip','edit-transcript','edit')) : ''}`}</div>`);
}

function dashboard(s) {
  const records = s.records();
  const isDemo = records[0]?.demo;
  const rows = records.slice(0,2);
  const valid = records.filter(row => row.Valid === 'Valid').length;
  const partial = records.length - valid;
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
  <div class="r-context">${badge('Gateway offline','warning')}<span>${esc([siteLabel,shiftLabel,dateLabel].join(' · '))}</span>${badge(isDemo ? 'Data simulasi' : 'Data sesi')}</div>
  ${grid(
    metric('Transmisi',records.length,'Baris produksi'), metric('Data lengkap',valid,Math.round(valid * 100 / (records.length || 1)) + '% dari total'),
    metric('Data parsial',partial,'Kolom kosong atau ucapan kurang jelas'),
  )}
  ${pair(
    card('Aktivitas transmisi',`<p>00:00 – 23:59 · Record sesi per dua jam</p><div class="r-chart" role="img"
      aria-label="${chart.map(([hour,count]) => hour + ':00 ' + count + ' record').join(', ')}">
      ${chart.map(([hour,count]) => `<div title="${hour}:00 · ${count} record"><span class="${count === peak ? 'peak' : ''}" style="--bar:${count / peak * 100}%"></span><small>${hour}</small></div>`).join('')}</div>`),
    card('Status sistem',statusRow('Offline', 'Radio gateway', 'warning') + statusRow('Manual', 'Audio capture') +
      statusRow('Di browser', 'Transkripsi langsung', 'valid') +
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
        <p>Gunakan mikrofon perangkat atau sambungkan receiver radio.</p></div>
      <span class="r-badge" data-monitor-status>Siap</span>
    </div>
    <div class="r-live-input-controls">
      <label class="r-field">Input audio<select data-monitor-device><option value="">Input bawaan perangkat</option></select></label>
      <div class="r-actions">
        <button type="button" class="r-button primary" data-monitor-toggle>${icon('play')}<span>Mulai transkripsi</span></button>
        <button type="button" class="r-button" data-monitor-sound hidden>${icon('volume')}<span>Bisukan</span></button>
      </div>
    </div>
    <p class="r-live-input-message" data-monitor-message role="status"></p>
    <section class="r-live-speech" aria-labelledby="r-live-speech-title">
      <div class="r-live-speech-heading"><strong id="r-live-speech-title">Subtitle langsung</strong>
        ${s.canEdit ? '<span class="r-badge" data-speech-status>Siap</span>' : '<span class="r-badge">Akses lihat</span>'}
      </div>
      ${s.canEdit ? `<p data-speech-message role="status">Klik Mulai transkripsi, lalu bicara ke mikrofon.</p>
        <div class="r-live-subtitle">
          <p class="r-live-speech-text" data-speech-empty>Menunggu ucapan…</p>
          <p class="r-live-speech-text" data-speech-interim hidden></p>
          <p class="r-live-speech-text" data-speech-final aria-live="polite" hidden></p>
        </div>
        <div data-speech-latest hidden>
          <div class="r-actions"><span class="r-badge" data-speech-result role="status"></span>
            ${go('Production Data','data','table')}</div>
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
  </section>`;
}

export function liveResults(s) {
  const rows = s.records().filter(row => row.site === s.live.site && row.shift === s.live.shift &&
    (!s.live.channel || row.channel === s.live.channel));
  const row = rows[0];
  return (row ? pair(transmission(s,row),card('Kolom produksi',fields(row)
      + `<p class="r-spacer">${badge(row.Valid)}</p>`),'r-live-pair') : '') +
    card('Transmisi terbaru',table(rows,{limit:8,emptyText:'Belum ada data untuk site, shift, dan channel ini.'}));
}

function live(s) {
  const channels = [...new Set(['CH 01 / Hauling', s.live.channel, ...s.records().map(row => row.channel)].filter(Boolean))];
  return heading('Live Radio','Ucapan langsung diformat menjadi baris Production Data.',
    actions(go('Production Data','data','table'),go('Radio Sources','sources','radio'))) +
    liveInput(s) +
    `<form class="r-filters r-live-filters" data-form="live-filter">${select('Site','site',RADIO_SITES,s.live.site)}
      ${select('Channel radio','channel',[['','Receiver lokal'], ...channels],s.live.channel)}
      ${select('Shift','shift',SHIFTS,s.live.shift)}</form>` +
    `<div data-live-results>${liveResults(s)}</div>`;
}

function record(s) {
  const row = s.selected;
  return heading('Detail transmisi', row.Unit || 'Unit belum terbaca',actions(back('Kembali',s.recordBack))) +
    microphoneControls() +
    pair(transmission(s,row,true), card('Kolom produksi',fields(row) + `<p class="r-spacer">${badge(row.Valid)}</p>`),'r-live-pair');
}

function microphoneControls() {
  return `<div class="r-context" data-production-mic hidden>
    <span class="r-badge valid" data-production-mic-status role="status"></span>
    ${button('Hentikan mikrofon','stop-microphone','stop','danger')}
  </div>`;
}

const SHEET_COLUMNS = [...PRODUCTION_COLUMNS, ['transcript','Transkrip'], ...STATUS_COLUMNS];
export function productionSheet(s) {
  const rows = s.filteredRows();
  const visible = rows.slice(0,s.rowLimit);
  const demo = s.records()[0]?.demo;
  return `<section class="r-sheet" aria-label="Lembar kerja produksi">
    <div class="r-sheet-status"><strong>${icon('table')}Data produksi</strong><output>${rows.length} baris${demo ? ' · Data simulasi' : ''}</output></div>
    <div class="r-sheet-scroll" tabindex="0" role="region" aria-label="Tabel produksi">
      <table class="r-sheet-grid" aria-label="Lembar kerja produksi">
        <thead>
          <tr class="r-sheet-letters" aria-hidden="true"><td></td>${SHEET_COLUMNS.map((_,index) => `<td>${String.fromCharCode(65 + index)}</td>`).join('')}</tr>
          <tr class="r-sheet-headers"><th scope="col" class="r-sheet-index">#</th>${SHEET_COLUMNS.map(([,label]) => `<th scope="col">${label}</th>`).join('')}</tr>
        </thead>
        <tbody>${visible.length ? visible.map((row,index) => `<tr><th scope="row" class="r-sheet-index">${index + 1}</th>
          ${SHEET_COLUMNS.map(([field]) => {
            if (field === 'transcript') {
              return `<td class="r-sheet-transcript">${esc(row.transcript || (row.demo && row.id === 1 ? SAMPLE_TRANSCRIPT : ''))}</td>`;
            }
            if (field === 'Unit') {
              return `<td><button type="button" class="r-link r-sheet-unit" data-action="record:${row.id}" aria-label="Detail transmisi baris ${index + 1}${row.Unit ? ', ' + esc(row.Unit) : ''}">${esc(row.Unit) || '<span aria-hidden="true">⋯</span>'}</button></td>`;
            }
            return `<td class="${field === 'Load' || field === 'Time' ? 'r-sheet-number' : ''}">${esc(sheetValue(row,field))}</td>`;
          }).join('')}</tr>`).join('') :
          `<tr><td class="r-sheet-index"></td><td colspan="${SHEET_COLUMNS.length}">Tidak ada data yang cocok.</td></tr>`}</tbody>
      </table>
    </div>
    <div class="r-sheet-footer"><span>Produksi</span>
      ${visible.length < rows.length ? button('Tampilkan lebih banyak','more-data','table') : ''}</div>
  </section>`;
}

function production(s) {
  return heading('Production Data','Data hasil transkripsi Live Radio.',actions(
    button('Export Excel','sheet-download:xlsx','table','primary'),button('Export CSV','sheet-download:csv','file'))) +
    microphoneControls() + recordFilters(s) + productionSheet(s);
}

function exportSetup(s) {
  const { date, site, shift, format, auto } = s.export;
  return heading('Export Center','Unduh data produksi dalam format Excel atau CSV.',
    actions(`<a class="r-button" href="/radio/template" download>${icon('table')}Template Excel</a>`)) +
    pair(card('Scope data',group(input('Tanggal produksi','date',date,'date'),
      select('Site','site',[['','Semua site'], ...RADIO_SITES],site),select('Shift','shift',[['','Semua shift'],...SHIFTS],shift),
      select('Format','format',FORMATS,format)) +
      actions(button('Preview export','export-preview','eye','primary'))),
    card('Export otomatis',`<label class="r-check"><input type="checkbox" name="auto" ${auto ? 'checked' : ''} ${disabled(s.canEdit)}>Buat file otomatis setiap pergantian jam WIB</label>
      <p>File terbaru tersedia selama workspace terbuka.</p>
      ${actions(button('Simpan pengaturan','save-export','save','',!s.canEdit))}
      <div class="r-spacer" data-auto-export>${automaticExport(s.autoExport)}</div>`),'r-equal');
}

export function automaticExport(entry) {
  if (!entry) return '';
  return `<p>${esc(entry.name)} · ${entry.rows.length} baris</p>
    ${entry.blob ? button('Unduh file otomatis','auto-download','download') :
      entry.error ? button('Coba lagi','auto-retry','refresh') : badge('Sedang membuat file')}`;
}
function exportPreview(s) {
  const scope = s.export;
  const rows = s.exportRows(scope);
  const oversized = rows.length > 5000;
  const scopeText = [scope.date ? formatDate(scope.date) : 'Semua tanggal',scope.site || 'Semua site',
    scope.shift ? 'Shift ' + scope.shift : 'Semua shift'].join(' · ');
  return heading('Export Data · Preview','Pastikan cakupan dan isi sebelum menghasilkan file.',actions(back('Kembali pengaturan','export'))) +
    notice(rows.length + ' baris siap diexport',scopeText) +
    pair(card('Preview data', table(rows,{preview:true,limit:30,emptyText:'Tidak ada data produksi dalam cakupan ini.'})),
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
      input('Nama sumber','name',source.name,'text','maxlength="100" placeholder="Gateway BCP"'),
      select('Tipe radio','type',SOURCE_TYPES,source.type),
      select('Metode input','method',SOURCE_METHODS,source.method),
      input('Endpoint / path','endpoint',source.endpoint,'text','maxlength="260" placeholder="Alamat gateway atau folder audio"'),
      input('Talkgroup / Channel','channel',source.channel,'text','maxlength="80" placeholder="CH 01 / Hauling"')) +
      actions(button('Uji koneksi','check-source-form','plug'),button('Simpan sumber','save-source','save','primary'))),
    card('Petunjuk koneksi',`<ol class="r-guide"><li>Pastikan akses audio dari gateway atau vendor tersedia.</li>
      <li>Catat endpoint dan channel dari pengelola perangkat.</li><li>Simpan konfigurasi sumber.</li></ol>
      <p>Daftar ini tersimpan selama sesi browser. Pemeriksaan koneksi aktual memerlukan gateway yang terhubung ke aplikasi.</p>`),'r-wide-left');
}
function settings(s) {
  return heading('Settings','Pengaturan transkripsi dan output produksi.') +
    pair(card('Transkripsi',group(
      select('Bahasa transkripsi','language',[['id','Bahasa Indonesia'],['en','English']],s.settings.language,disabled(s.canEdit)),
      input('Zona waktu','zone','WIB (Asia/Jakarta)','text','readonly')) +
      actions(button('Uji koneksi STT','test-provider','plug','',!s.canEdit))),
    card('Data & export',group(select('Format default','defaultFormat',FORMATS,s.settings.format,disabled(s.canEdit))) +
      `<p>Atur cakupan dan pembuatan file otomatis di Export Center.</p>${actions(go('Pengaturan export','export','settings'))}`),'r-equal') +
    actions(button('Simpan pengaturan','save-settings','save','primary',!s.canEdit),
      button('Reset pengaturan','reset-settings','refresh','',!s.canEdit));
}

export const screens = {
  dashboard, live, record, data:production, export:exportSetup,
  'export-preview':exportPreview, sources, 'add-source':sourceForm, settings,
};

export const topLevel = { 'export-preview':'export', 'add-source':'sources' };
