import multer from 'multer';
import path from 'node:path';
import { canEditData } from './auth.js';
import { readSpreadsheetTables, xlsx, csv } from './spreadsheet.js';
import { exportMatrix } from './radio-data.js';
import { HEADERS, SAMPLE_ROWS } from '../../frontend/assets/js/radio-record.js';

const MIME = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv' };
const AUDIO = new Set(['.wav', '.mp3', '.m4a', '.ogg', '.webm', '.flac']);
const LIMIT = process.env.VERCEL ? 4 : 10;
const receiveFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMIT * 1024 * 1024, files: 1, fields: 4, fieldSize: 4096 },
}).single('file');

function fail(res, status, error) {
  return res.status(status).json({ error });
}

function editable(req, res, next) {
  if (!canEditData(req.user)) return fail(res, 403, 'Akun hanya memiliki akses lihat data.');
  next();
}

function upload(req, res, next) {
  receiveFile(req, res, error => error ? fail(res, 422, 'File terlalu besar atau tidak valid (maksimal ' + LIMIT + ' MB).') : next());
}

function csrf(req, res, next) {
  try { req.auth.csrf(req); }
  catch { return fail(res, 403, 'Sesi tidak valid. Muat ulang halaman.'); }
  next();
}

function providerEndpoint() {
  if (!process.env.RADIO_STT_URL || !process.env.RADIO_STT_TOKEN) return null;
  try {
    const url = new URL(process.env.RADIO_STT_URL);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function sendSpreadsheet(res, name, format, matrix) {
  const data = format === 'csv' ? csv(matrix) : xlsx(matrix, { name:'Production', timeColumns:[0] });
  res.set('Cache-Control', 'no-store, no-transform').attachment(name + '.' + format).type(MIME[format]).send(data);
}

export function radioRoutes(app, view) {
  app.get('/radio', (req, res) => view(req, res, 'radio', {
    label: 'Radio Operations', radioConfigured: Boolean(providerEndpoint()),
  }));

  app.post('/radio/parse', editable, upload, csrf, (req, res) => {
    if (!req.file) return fail(res, 422, 'Pilih file terlebih dahulu.');
    const format = path.extname(req.file.originalname).slice(1).toLowerCase();
    if (!Object.hasOwn(MIME, format)) return fail(res, 422, 'Gunakan XLSX atau CSV.');
    try {
      const parsed = readSpreadsheetTables(req.file.buffer, format, { allSheets:false, maxRows:5030 });
      const rows = parsed.rows.filter(row => row.some(value => String(value ?? '').trim()));
      if (rows.length < 2 || rows.length > 1001) return fail(res, 422, 'File harus berisi header dan 1–1.000 baris pada sheet pertama.');
      if (rows.some(row => row.length > 100 || row.some(value => String(value ?? '').length > 1000))) {
        return fail(res, 422, 'Maksimal 100 kolom dan 1.000 karakter per sel.');
      }
      const width = Math.max(...rows.map(row => row.length));
      const values = rows.map(row => Array.from({ length: width }, (_, index) => String(row[index] ?? '')));
      res.json({ headers: values[0], rows: values.slice(1), sheet: parsed.sheets[0]?.name ?? format.toUpperCase() });
    } catch (error) {
      fail(res, 422, error.status ? error.message : 'File tidak dapat dibaca.');
    }
  });

  app.get('/radio/template', (req, res) => {
    const sample = req.query.sample;
    const format = sample === 'csv' ? 'csv' : 'xlsx';
    const rows = sample ? SAMPLE_ROWS.map(row => Object.fromEntries(HEADERS.map((field,index) => [field,row[index]]))) : [];
    sendSpreadsheet(res, sample ? 'radio-contoh' : 'radio-template', format, exportMatrix(rows, { excel:format === 'xlsx' }));
  });

  app.post('/radio/export', csrf, (req, res) => {
    const { format, rows } = req.body ?? {};
    if (!Object.hasOwn(MIME, format) || !Array.isArray(rows) || rows.length > 5000) {
      return fail(res, 422, 'Format atau jumlah data tidak valid (maksimal 5.000 record per ekspor).');
    }
    const matrix = exportMatrix(rows, { excel:format === 'xlsx' });
    if (matrix.length === 1) return fail(res, 422, 'Tidak ada data produksi dalam cakupan ini.');
    sendSpreadsheet(res, 'radio-production', format, matrix);
  });

  app.post('/radio/transcribe', editable, upload, csrf, async (req, res) => {
    if (!req.file || !AUDIO.has(path.extname(req.file.originalname).toLowerCase())) return fail(res, 422, 'Format audio tidak didukung.');
    const endpoint = providerEndpoint();
    if (!endpoint) return fail(res, 503, 'Provider transkripsi belum dikonfigurasi. Putar audio dan isi transkrip manual.');
    const language = req.body.language === 'en' ? 'en' : 'id';
    try {
      const form = new FormData();
      form.append('file', new Blob([req.file.buffer], { type: req.file.mimetype }), req.file.originalname);
      form.append('language', language);
      const response = await fetch(endpoint, {
        method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RADIO_STT_TOKEN },
        body: form, signal: AbortSignal.timeout(45000), redirect: 'error',
      });
      if (!response.ok) throw new Error('Respons provider gagal.');
      const { text } = await response.json();
      if (typeof text !== 'string' || !text.trim() || text.length > 10000) throw new Error('Transkrip tidak valid.');
      res.json({ text: text.trim() });
    } catch {
      fail(res, 502, 'Transkripsi gagal. Periksa konfigurasi provider atau gunakan input manual.');
    }
  });
}
