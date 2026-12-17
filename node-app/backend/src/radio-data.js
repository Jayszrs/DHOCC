import { HEADERS, normalizeRecord, hasProductionFields } from '../../frontend/assets/js/radio-record.js';

export { HEADERS, normalizeRecord };

export function exportMatrix(rows) {
  const records = rows.map(input => ({
    ...normalizeRecord(input),
    transcript:typeof input?.transcript === 'string' ? input.transcript.trim().slice(0,10000) : '',
  })).filter(row => row.Valid !== 'Invalid' && (row.transcript || hasProductionFields(row)));
  const includeTranscript = records.some(row => row.transcript);
  const headers = includeTranscript ? [...HEADERS,'Transkrip'] : HEADERS;
  return [headers, ...records.map(row => {
    const cells = HEADERS.map(field => field === 'Load' ? (/^\d{1,6}$/.test(row.Load) ? Number(row.Load) : '') : row[field]);
    if (includeTranscript) cells.push(row.transcript);
    return cells;
  })];
}
