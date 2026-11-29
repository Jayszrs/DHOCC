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
