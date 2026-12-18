import { PRODUCTION_COLUMNS, normalizeRecord, hasProductionFields, productionTime } from '../../frontend/assets/js/radio-record.js';

function toExcelTime(time) {
  if (!time) return '';
  const [hour,minute,second] = time.split(':').map(Number);
  return (hour * 3600 + minute * 60 + second) / 86400;
}

export function exportMatrix(rows, { excel = false } = {}) {
  const matrix = [PRODUCTION_COLUMNS.map(([,label]) => label)];
  for (const input of rows) {
    const row = normalizeRecord({...input,Time:productionTime(input?.Time)});
    const hasTranscript = input?.hasTranscript === true || (typeof input?.transcript === 'string' && input.transcript.trim());
    if (row.Valid === 'Invalid' || (!hasProductionFields(row) && !hasTranscript)) continue;
    if (excel) row.Time = toExcelTime(row.Time);
    row.Load = /^\d{1,6}$/.test(row.Load) ? Number(row.Load) : '';
    matrix.push(PRODUCTION_COLUMNS.map(([field]) => row[field]));
  }
  return matrix;
}
