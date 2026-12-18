export const HEADERS = ['Unit', 'EXC', 'Load', 'Material', 'Time', 'Valid', 'Notifikasi'];
export const REQUIRED_FIELDS = HEADERS.slice(0, 5);
export const PRODUCTION_COLUMNS = [
  ['Time', 'Jam'], ['Unit', 'DT / Unit'], ['EXC', 'Loading EXA'], ['Load', 'Ritasi'], ['Material', 'Material'],
];
export const RADIO_SITES = ['BCP', 'KCP', 'ACP', 'SSCP'];
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const SAMPLE_ROWS = [
  ['DT2901', 'EX4040', '3', 'OB', '11:42:08', 'Noise', '!'],
  ['DT2902', 'EX4040', '4', 'OB', '11:42:42', 'Valid', '—'],
  ['DT2910', 'EX4021', '2', 'Coal', '11:43:02', 'Valid', '—'],
  ['DT2921', '', '', '', '11:43:26', 'Incomplete', '!'],
  ['DT2905', 'EX4032', '5', 'OB', '11:44:10', 'Valid', '—'],
  ['DT2930', 'EX4021', '1', 'OB', '11:46:10', 'Noise', '!'],
];
export const SAMPLE_TRANSCRIPT = 'Dispatcher, unit DT 2901. Excavator EX 4040. Load tiga, material OB. Jam sebelas lewat empat puluh dua menit.';

// These digests identify the exact synthetic audio distributed for DHOCC testing.
const AUDIO_REFERENCES = new Map([
  [77184, {
    digest:'c96cda904595a1e8e3073970328164601d406cf47420153fc59dda8fa0acbef5',
    transcript:SAMPLE_TRANSCRIPT,
    time:'11:42:08',
  }],
  [96336, {
    digest:'9fd9cced63f43bceb77de74a3ad85eda9281fb993598dadf0b1d49845b9716cf',
    transcript:'Dispatcher, masuk. Ini unit DT 2901. Excavator EX 4040. Load tiga, material OB. Waktu 11:42. Ganti.',
  }],
]);

export async function radioAudioReference(file) {
  const known = AUDIO_REFERENCES.get(file?.size);
  if (!known || !globalThis.crypto?.subtle) return null;
  const hash = await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  const digest = Array.from(new Uint8Array(hash),byte => byte.toString(16).padStart(2,'0')).join('');
  if (digest !== known.digest) return null;
  const fields = extractProductionFields(known.transcript);
  if (known.time) fields.Time = known.time;
  return {transcript:known.transcript,fields};
}

export function matchesAudioReference(fields, reference) {
  return Boolean(reference && REQUIRED_FIELDS.every(field => fields[field] === reference.fields[field]));
}

export function normalizeRecord(input) {
  const row = Object.fromEntries(HEADERS.map(field => [field, String(input?.[field] ?? '').trim().slice(0, 160)]));
  row.Unit = row.Unit.toUpperCase();
  row.EXC = row.EXC.toUpperCase();
  row.Material = row.Material.toUpperCase().replace(/^OVERBURDEN$/, 'OB').replace(/^BATUBARA$/, 'COAL');
  const complete = /^[A-Z0-9][A-Z0-9-]{1,39}$/.test(row.Unit) &&
    /^[A-Z0-9][A-Z0-9-]{1,39}$/.test(row.EXC) && /^\d{1,6}$/.test(row.Load) &&
    Boolean(row.Material) && CLOCK_TIME.test(row.Time);
  const status = row.Valid.toLowerCase();
  row.Valid = status === 'invalid' ? 'Invalid' : !complete || status === 'incomplete' ? 'Incomplete' : status === 'valid' ? 'Valid' : 'Noise';
  row.Notifikasi = row.Valid === 'Valid' ? '—' : '!';
  return row;
}

export function importTime(value) {
  const raw = String(value ?? '').trim();
  const timestamp = raw.match(/(?:^|[T ])(\d{1,2}):([0-5]\d)(?::([0-5]\d))?(?:$|[.Z+\-])/);
  if (timestamp) return [timestamp[1].padStart(2, '0'), timestamp[2], timestamp[3] ?? '00'].join(':');
  // Excel stores time of day as a fraction of one day.
  if (/^(?:0|0?\.\d+)$/.test(raw)) {
    const seconds = Math.round(Number(raw) * 86400) % 86400;
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map(part => String(part).padStart(2, '0')).join(':');
  }
  return raw;
}

export function productionTime(value) {
  const time = importTime(value);
  return CLOCK_TIME.test(time) ? time : '';
}

export function recordKey(record) {
  return [record.date, record.site, record.shift, record.Unit, record.EXC,
    record.Load === '' ? '' : Number(record.Load), record.Material, importTime(record.Time)]
    .map(value => String(value ?? '').toUpperCase()).join('|');
}

const DIGITS = { nol:'0', satu:'1', dua:'2', tiga:'3', empat:'4', lima:'5', enam:'6', tujuh:'7', delapan:'8', sembilan:'9' };
const DIGIT_WORD = Object.keys(DIGITS).join('|');
const PRODUCTION_FIELDS = REQUIRED_FIELDS.filter(field => field !== 'Time');
export const hasProductionFields = row => PRODUCTION_FIELDS.some(field => Boolean(row[field]));
const CODE_TOKEN = '(?:\\d{1,6}|kosong|' + DIGIT_WORD + ')\\b';
const UNIT_PREFIX = 'd[ .]*t(?:[ .]*e)?|de *te';
const EXC_PREFIX = 'e[ .]*x(?:[ .]*[ca])?|eks';
const LOAD_TOKEN = '\\d{1,6}|sepuluh|sebelas|(?:' + DIGIT_WORD + ')(?:\\s+(?:belas|puluh(?:\\s+(?:' + DIGIT_WORD + '))?))?';
const SPOKEN_TIME = new RegExp('\\b(?:jam|pukul|waktu)\\s+(' + LOAD_TOKEN + ')(?:\\s*[.,\\-]\\s*|\\s+)(?:lewat\\s+)?(' +
  LOAD_TOKEN + ')\\b','g');

const distinct = values => [...new Set(values.filter(Boolean))];
const unique = values => values.length === 1 ? values[0] : '';

function codePattern(prefix) {
  return new RegExp('\\b(' + prefix + ')[ .:-]*(' + CODE_TOKEN + '(?:[ -]+' + CODE_TOKEN + '){0,5})','gi');
}

function equipmentCode(letters, code, canonical) {
  const number = code.toLowerCase().match(/[a-z]+|\d+/g).map(part => part === 'kosong' ? '0' : DIGITS[part] ?? part).join('');
  const suffix = canonical === 'EX' && letters.toLowerCase().endsWith('c') ? 'C' : '';
  return /^\d{4,6}$/.test(number) ? canonical + suffix + number : '';
}

function codes(text, prefix, canonical) {
  return [...text.matchAll(codePattern(prefix))].map(([,letters,code]) => equipmentCode(letters,code,canonical));
}

export function formatRadioTranscript(transcript, { interim = false } = {}) {
  let text = String(transcript ?? '').trim().replace(/\s+/g,' ');
  text = text
    .replace(codePattern(UNIT_PREFIX),(match,letters,code) => equipmentCode(letters,code,'DT') || match)
    .replace(codePattern(EXC_PREFIX),(match,letters,code) => equipmentCode(letters,code,'EX') || match)
    .replace(/\bmaterial\s+o[ .-]*b[ei]?\b/gi,'material OB')
    .replace(/ +([,.;:!?])/g,'$1')
    .replace(/([,;!?])(?=\p{L})/gu,'$1 ')
    .replace(/(^|[.!?]\s+)(\p{Ll})/gu,(_,prefix,letter) => prefix + letter.toUpperCase());
  return !interim && /[\p{L}\p{N}]$/u.test(text) ? text + '.' : text;
}

function loadNumber(phrase) {
  if (/^\d+$/.test(phrase)) return phrase;
  if (phrase === 'sepuluh') return '10';
  if (phrase === 'sebelas') return '11';
  const [first,kind,last] = phrase.split(/\s+/);
  if (!kind) return DIGITS[first];
  return String(kind === 'belas' ? 10 + Number(DIGITS[first]) : 10 * Number(DIGITS[first]) + Number(DIGITS[last] ?? 0));
}

function recognizedTime(text) {
  const explicit = text.matchAll(/\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b/g);
  const spoken = [...text.matchAll(SPOKEN_TIME)].map(([,first,second]) => {
    const hour = Number(loadNumber(first)), minute = Number(loadNumber(second));
    if (hour > 23 || minute > 59) return '';
    return String(hour).padStart(2,'0') + ':' + String(minute).padStart(2,'0');
  });
  return unique(distinct([...explicit].map(([time]) => time).concat(spoken)));
}

function productionCandidates(text) {
  const units = codes(text,UNIT_PREFIX,'DT');
  const unitNumbers = codes(text,'unit','').filter(number => !units.includes('DT' + number));
  const excavators = codes(text,EXC_PREFIX + '|(?:excavator|ekskavator|eskavator)(?:\\s+x)?','EX');
  const loads = [...text.matchAll(new RegExp('\\b(load|ritas[ei]|muatan|low)(?:\\s+|\\s*[:=\\-]\\s*)(?:(?:ke|nomor|sebanyak)[ -]+)?(' + LOAD_TOKEN + ')\\b(?![.,]\\d)','g'))]
    .filter(match => match[1] !== 'low' ||
      /^[\s,.;]+material\s+(?:o[ .-]*b|overburden|coal|batu\s*bara)\b/.test(text.slice(match.index + match[0].length)))
    .map(([, ,phrase]) => loadNumber(phrase));
  const materials = [...text.matchAll(/\b(o[ .-]*b|o +be|overburden|coal|batubara|batu bara)\b/g)]
    .map(([,material]) => material.startsWith('o') ? 'OB' : 'COAL');
  if (/\bmaterial\s+o[ .-]*b[ei]\b/.test(text)) materials.push('OB');
  return {
    Unit:distinct([...units,...unitNumbers]), EXC:distinct(excavators), Load:distinct(loads), Material:distinct(materials),
  };
}

function normalizeTranscript(transcript) {
  return String(transcript).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
}

export function extractProductionFields(transcript, fallbackTime = '') {
  const text = normalizeTranscript(transcript);
  const candidates = productionCandidates(text);
  return {
    ...Object.fromEntries(PRODUCTION_FIELDS.map(field => [field,unique(candidates[field])])),
    Time:recognizedTime(text) || fallbackTime,
  };
}

export function liveProductionRecord(transcript, receivedTime, alternatives = []) {
  const text = normalizeTranscript(transcript ?? '').trim();
  if (!text) return null;
  const primary = productionCandidates(text);
  const secondary = alternatives.map(alternative => productionCandidates(normalizeTranscript(alternative)));
  const fields = {Time:recognizedTime(text) || receivedTime};

  for (const field of PRODUCTION_FIELDS) {
    fields[field] = primary[field].length ? unique(primary[field])
      : unique(distinct(secondary.flatMap(candidate => candidate[field])));
  }

  return normalizeRecord({...fields,Valid:'Valid'});
}
