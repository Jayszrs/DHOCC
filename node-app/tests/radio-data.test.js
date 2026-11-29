import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRecord,exportMatrix,HEADERS} from '../backend/src/radio-data.js';
import {importTime,recordKey} from '../frontend/assets/js/radio-record.js';
const valid={Unit:'dt2901',EXC:'ex4040',Load:'3',Material:'ob',Time:'11:42:08',Valid:'Valid'};
test('normalizes valid record and notification',()=>{const r=normalizeRecord(valid);assert.equal(r.Unit,'DT2901');assert.equal(r.Valid,'Valid');assert.equal(r.Notifikasi,'—');});
test('incomplete data cannot be exported as valid',()=>{assert.equal(normalizeRecord({...valid,Time:''}).Valid,'Incomplete');assert.equal(normalizeRecord({...valid,Load:'abc'}).Valid,'Incomplete');});
test('only complete valid records are exported',()=>{assert.deepEqual(exportMatrix([valid,{...valid,Valid:'Noise'},{...valid,Valid:'Invalid'},{...valid,EXC:''}]),[HEADERS,['DT2901','EX4040',3,'OB','11:42:08','Valid','—']]);});

test('import treats equivalent Excel and clock times as duplicates within a production shift', () => {
  const row = {...normalizeRecord({...valid,Time:importTime('0.5')}), date:'2026-11-29', site:'Site A', shift:'1'};
  assert.equal(row.Time, '12:00:00');
  assert.equal(recordKey(row), recordKey({...row, Time:'12:00', Load:'003'}));
  assert.notEqual(recordKey(row), recordKey({...row, shift:'2'}));
  assert.notEqual(recordKey(row), recordKey({...row, date:'2026-11-30'}));
});

test('explicit incomplete status requires dispatcher review even when fields are filled', () => {
  assert.equal(normalizeRecord({...valid, Valid:'incomplete'}).Valid, 'Incomplete');
  assert.deepEqual(exportMatrix([{...valid, Valid:'incomplete'}]), [HEADERS]);
});
