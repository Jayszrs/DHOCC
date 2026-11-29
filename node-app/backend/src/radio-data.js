import { HEADERS, normalizeRecord } from '../../frontend/assets/js/radio-record.js';

export { HEADERS, normalizeRecord };

export function exportMatrix(rows) {
  return [HEADERS, ...rows.map(normalizeRecord).filter(row => row.Valid === 'Valid')
    .map(row => HEADERS.map(field => field === 'Load' ? Number(row[field]) : row[field]))];
}
