import { HEADERS, normalizeRecord, hasProductionFields } from '../../frontend/assets/js/radio-record.js';

export { HEADERS, normalizeRecord };

export function exportMatrix(rows) {
  return [HEADERS, ...rows.map(normalizeRecord).filter(row => row.Valid !== 'Invalid' && hasProductionFields(row))
    .map(row => HEADERS.map(field => field === 'Load' ? (/^\d{1,6}$/.test(row.Load) ? Number(row.Load) : '') : row[field]))];
}
