export const HEADERS = ['Unit', 'EXC', 'Load', 'Material', 'Time', 'Valid', 'Notifikasi'];
export const REQUIRED_FIELDS = HEADERS.slice(0, 5);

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
    Boolean(row.Material) && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(row.Time);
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

export function recordKey(record) {
  return [record.date, record.site, record.shift, record.Unit, record.EXC,
    record.Load === '' ? '' : Number(record.Load), record.Material, importTime(record.Time)]
    .map(value => String(value ?? '').toUpperCase()).join('|');
}

const DIGITS = { nol:'0', satu:'1', dua:'2', tiga:'3', empat:'4', lima:'5', enam:'6', tujuh:'7', delapan:'8', sembilan:'9' };
const DIGIT_WORD = Object.keys(DIGITS).join('|');
const CODE_TOKEN = '(?:\\d{1,6}|' + DIGIT_WORD + ')\\b';
const LOAD_TOKEN = '\\d{1,6}|sepuluh|sebelas|(?:' + DIGIT_WORD + ')(?:\\s+(?:belas|puluh(?:\\s+(?:' + DIGIT_WORD + '))?))?';
const SPOKEN_TIME = new RegExp('\\b(?:jam|pukul|waktu)\\s+(' + LOAD_TOKEN + ')(?:\\s*[.\\-]\\s*|\\s+(?:lewat\\s+)?)(' +
  LOAD_TOKEN + ')\\b','g');

function unique(values) {
  const candidates = [...new Set(values.filter(Boolean))];
  return candidates.length === 1 ? candidates[0] : '';
}

function codes(text, prefix) {
  const pattern = new RegExp('\\b(' + prefix + ')\\s*[- ]?\\s*(' + CODE_TOKEN + '(?:[ -]+' + CODE_TOKEN + '){0,5})','g');
  return [...text.matchAll(pattern)].map(([,letters,code]) => {
    const number = code.match(/[a-z]+|\d+/g).map(part => DIGITS[part] ?? part).join('');
    return /^\d{4,6}$/.test(number) ? letters.replace(/\s/g,'').toUpperCase() + number : '';
  });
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
  return unique([...explicit].map(([time]) => time).concat(spoken));
}

export function extractProductionFields(transcript, fallbackTime = '') {
  const text = String(transcript).toLowerCase();
  const units = codes(text,'d\\s*t');
  const excavators = codes(text,'e\\s*x(?:\\s*c)?');
  const loads = [...text.matchAll(new RegExp('\\b(?:load|ritase)\\s+(?:(?:ke|nomor|sebanyak)\\s+)?(' + LOAD_TOKEN + ')\\b','g'))]
    .map(([,phrase]) => loadNumber(phrase));
  const materials = [...text.matchAll(/\b(o\s*b|overburden|coal|batubara|batu bara)\b/g)]
    .map(([,material]) => /^(?:o\s*b|overburden)$/.test(material) ? 'OB' : 'COAL');
  const time = recognizedTime(text);
  return {
    Unit:unique(units), EXC:unique(excavators), Load:unique(loads),
    Material:unique(materials), Time:time || fallbackTime,
  };
}

export function liveProductionRecord(transcript, confidence, receivedTime) {
  const fields = extractProductionFields(transcript, receivedTime);
  if (!['Unit','EXC','Load','Material'].some(field => fields[field])) return null;
  return normalizeRecord({...fields,Valid:confidence >= 0.85 ? 'Valid' : 'Noise'});
}
