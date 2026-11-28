export const HEADERS=['Unit','EXC','Load','Material','Time','Valid','Notifikasi'];
export function normalizeRecord(input){
 const clean=v=>String(v??'').trim().slice(0,160);
 const row=Object.fromEntries(HEADERS.map(k=>[k,clean(input?.[k])]));
 row.Unit=row.Unit.toUpperCase();row.EXC=row.EXC.toUpperCase();row.Material=row.Material.toUpperCase();
 const complete=/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(row.Unit)&&/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(row.EXC)&&/^\d{1,6}$/.test(row.Load)&&row.Material.length>0&&/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(row.Time);
 row.Valid=row.Valid==='Invalid'?'Invalid':!complete?'Incomplete':row.Valid==='Valid'?'Valid':'Noise';
 row.Notifikasi=row.Valid==='Valid'?'—':'!';return row;
}
export function exportMatrix(rows){return [HEADERS,...rows.map(normalizeRecord).filter(r=>r.Valid==='Valid').map(r=>HEADERS.map(k=>k==='Load'?Number(r[k]):r[k]))];}
