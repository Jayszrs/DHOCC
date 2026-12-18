import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {unzipSync,strFromU8} from 'fflate';
import {exportMatrix} from '../backend/src/radio-data.js';
import {readSpreadsheetTables,xlsx} from '../backend/src/spreadsheet.js';
import {extractProductionFields,formatRadioTranscript,importTime,liveProductionRecord,matchesAudioReference,normalizeRecord,radioAudioReference,recordKey} from '../frontend/assets/js/radio-record.js';
import {createRadioVocabulary} from '../frontend/assets/js/radio-vocabulary.js';
const valid={Unit:'dt2901',EXC:'ex4040',Load:'3',Material:'ob',Time:'11:42:08',Valid:'Valid'};
const exportHeaders=['Jam','DT / Unit','Loading EXA','Ritasi','Material'];
test('normalizes valid record and notification',()=>{const r=normalizeRecord(valid);assert.equal(r.Unit,'DT2901');assert.equal(r.Valid,'Valid');assert.equal(r.Notifikasi,'—');});
test('incomplete data cannot be exported as valid',()=>{assert.equal(normalizeRecord({...valid,Time:''}).Valid,'Incomplete');assert.equal(normalizeRecord({...valid,Load:'abc'}).Valid,'Incomplete');});
test('production export keeps recognized fields from complete and partial records',()=>{
  assert.deepEqual(exportMatrix([valid,{...valid,Valid:'Noise'},{...valid,Valid:'Invalid'},{...valid,EXC:'',Load:''},{Time:'11:42:08'}]),[
    exportHeaders,
    ['11:42:08','DT2901','EX4040',3,'OB'],
    ['11:42:08','DT2901','EX4040',3,'OB'],
    ['11:42:08','DT2901','','','OB'],
  ]);
  assert.deepEqual(exportMatrix([]),[exportHeaders]);
});

test('production workbooks use actual Excel time cells and numeric ritasi', () => {
  const matrix = exportMatrix([valid,{...valid,Time:'00:00',Unit:'02901',Load:'0'}],{excel:true});
  const workbook = xlsx(matrix,{name:'Production',timeColumns:[0]});
  const files = unzipSync(workbook);
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  const styles = strFromU8(files['xl/styles.xml']);
  assert.match(styles,/numFmtId="166" formatCode="hh:mm:ss"/);
  assert.match(sheet,/<c r="A2" s="12"><v>0\./);
  assert.match(sheet,/<c r="A3" s="13"><v>0<\/v>/);
  assert.match(sheet,/<c r="D2" s="3"><v>3<\/v>/);
  const rows = readSpreadsheetTables(workbook,'xlsx').rows;
  assert.deepEqual(rows[0],exportHeaders);
  assert.equal(importTime(rows[1][0]),'11:42:08');
  assert.deepEqual(rows[2],['0','02901','EX4040','0','OB']);
});

test('import treats equivalent Excel and clock times as duplicates within a production shift', () => {
  const row = {...normalizeRecord({...valid,Time:importTime('0.5')}), date:'2026-11-29', site:'Site A', shift:'1'};
  assert.equal(row.Time, '12:00:00');
  assert.equal(recordKey(row), recordKey({...row, Time:'12:00', Load:'003'}));
  assert.notEqual(recordKey(row), recordKey({...row, shift:'2'}));
  assert.notEqual(recordKey(row), recordKey({...row, date:'2026-11-30'}));
});

test('historical incomplete records are included even when fields are filled', () => {
  assert.equal(normalizeRecord({...valid, Valid:'incomplete'}).Valid, 'Incomplete');
  assert.deepEqual(exportMatrix([{...valid,Valid:'incomplete'}])[1],['11:42:08','DT2901','EX4040',3,'OB']);
});

test('live radio recognizes spoken and numeric codes, material, and received time', () => {
  const spoken = 'D T dua sembilan nol satu, E X 40 40, ritase ke dua belas, material O B.';
  assert.deepEqual(extractProductionFields(spoken,'11:42:08'),{
    Unit:'DT2901', EXC:'EX4040', Load:'12', Material:'OB', Time:'11:42:08',
  });
  assert.equal(liveProductionRecord(spoken,'11:42:08',['DT2902, EX4040, load lima, material coal']).Valid,'Valid');
  assert.equal(liveProductionRecord('Dispacir, Unit DTE 2901.','11:42:08').Unit,'DT2901');
});

test('live radio maps spoken loading EXA and ritasi into the production form', () => {
  const text = 'Jam sebelas lewat empat puluh dua, unit 02901, loading EXA empat nol empat nol, ritasi tiga, material OB.';
  assert.deepEqual(exportMatrix([liveProductionRecord(text,'12:00:00')]),[
    exportHeaders,
    ['11:42:00','02901','EX4040',3,'OB'],
  ]);
  assert.equal(liveProductionRecord('Unit 2901, DT2901, ritasi 3.','11:42:08').Unit,'DT2901');
});

test('live radio saves unambiguous fields even when another field conflicts', () => {
  assert.equal(liveProductionRecord('   ','11:42:08'),null);
  const unclear = liveProductionRecord('DT2901, DT2902, EX4040, load tiga, material coal.','11:42:08');
  assert.equal(unclear.Unit,'');
  assert.equal(unclear.Valid,'Incomplete');
  assert.deepEqual(exportMatrix([unclear]),[exportHeaders,['11:42:08','','EX4040',3,'COAL']]);
});

test('utterances without production fields keep their timestamp in the new format', () => {
  const transcript = 'Halo, suara masuk.';
  const row = liveProductionRecord(transcript,'11:42:08');
  assert.deepEqual(exportMatrix([{...row,transcript},valid]),[
    exportHeaders,
    ['11:42:08','','','',''],
    ['11:42:08','DT2901','EX4040',3,'OB'],
  ]);
  assert.deepEqual(exportMatrix([{...row,hasTranscript:true}]),[exportHeaders,['11:42:08','','','','']]);
});

test('radio captions clean up spacing and complete codes without filling missing digits', () => {
  assert.equal(formatRadioTranscript('  dispatcher , unit de te 29 01, e x 4 0 4 0, material o b  '),
    'Dispatcher, unit DT2901, EX4040, material OB.');
  assert.equal(formatRadioTranscript('unit DT291', {interim:true}), 'Unit DT291');
  assert.equal(formatRadioTranscript('[gibur]'), '[gibur]');
  assert.equal(formatRadioTranscript('unit DT2901,material obi'), 'Unit DT2901, material OB.');
  assert.equal(liveProductionRecord('Material OBE','11:42:08').Material, 'OB');
});

test('confirmed corrections persist for the same account, site, and language', () => {
  const values = new Map();
  const storage = {getItem:key => values.get(key),setItem:(key,value) => values.set(key,value)};
  const vocabulary = createRadioVocabulary('dispatcher',storage);
  vocabulary.remember('BCP','id',{Unit:'DT2901'},'Unit detai 2901 masuk.','Unit DT2901 masuk.');
  const restored = createRadioVocabulary('dispatcher',storage);
  assert.equal(restored.correct('BCP','id','unit detai 2901 masuk'), 'Unit DT2901 masuk.');
  assert.equal(restored.correct('BCP','id','Panggil detai 2901 lagi.'), 'Panggil DT2901 lagi.');
  assert.equal(restored.correct('BCP','id','Panggil detai 2902 lagi.'), 'Panggil detai 2902 lagi.');
  assert.equal(restored.correct('KCP','id','Panggil detai 2901 lagi.'), 'Panggil detai 2901 lagi.');
  assert.equal(restored.correct('BCP','en','Panggil detai 2901 lagi.'), 'Panggil detai 2901 lagi.');
  assert.equal(createRadioVocabulary('other',storage).correct('BCP','id','Panggil detai 2901 lagi.'), 'Panggil detai 2901 lagi.');
  assert.match(restored.prompt('BCP','id','Unit detai'), /DT2901/);
  assert.equal(restored.prompt('BCP','id','Halo, cek suara.'), '');
  restored.remember('BCP','id',{Unit:'DT2901'},'Unit DT2902 siap.','Unit DT2901 siap.');
  assert.equal(restored.correct('BCP','id','Unit DT2902 siap.'), 'Unit DT2902 siap.');
});

test('live radio fills a missing field from consistent recognition alternatives', () => {
  const alternatives = ['DT2901 EX4040, load tiga, material OB','DT2901 EX 40 40, load tiga, material OB'];
  assert.equal(liveProductionRecord('DT2901, load tiga, material OB','11:42:08',alternatives).EXC,'EX4040');
  assert.equal(liveProductionRecord('DT2901, load tiga, material OB','11:42:08',[...alternatives,'EX4041']).EXC,'');
});

test('live radio extracts the full record from the Whisper transcription of the sample audio', () => {
  const transcript = 'Dispacir, Unit DT2901. Excavator X 4040. Low 3, Material OB. Jam 11 lewat 42 menit.';
  assert.deepEqual(liveProductionRecord(transcript,'12:00:00'),{
    Unit:'DT2901',EXC:'EX4040',Load:'3',Material:'OB',Time:'11:42',Valid:'Valid',Notifikasi:'—',
  });
  assert.equal(liveProductionRecord('DT2901 EX4040, low 3, cek tekanan. Material OB.','12:00:00').Load,'');
  assert.deepEqual(liveProductionRecord('Low-3, material OB. Jam 11, lewat 42 menit.','12:00:00'),{
    Unit:'',EXC:'',Load:'3',Material:'OB',Time:'11:42',Valid:'Incomplete',Notifikasi:'!',
  });
});

test('imported radio transcripts recognize spoken clock times and common numeric punctuation', () => {
  const announcement='DT 2901, EX 4040, load tiga, material OB.';
  assert.equal(extractProductionFields(announcement+' Waktu sebelas empat puluh dua.').Time,'11:42');
  assert.equal(extractProductionFields(announcement+' Jam 11.42.').Time,'11:42');
  assert.equal(extractProductionFields(announcement+' Waktu 11-42.').Time,'11:42');
  assert.equal(extractProductionFields(announcement+' Pukul 24.75.').Time,'');
});

test('short equipment IDs from misrecognized speech stay blank', () => {
  const fields=extractProductionFields('Ini unit DT291, Excavator AX-4-0. Load 3, Material OB. Waktu 11-42.');
  assert.deepEqual(fields,{Unit:'',EXC:'',Load:'3',Material:'OB',Time:'11:42'});
  const live=liveProductionRecord('DT291, EX4040, load 3, material OB.','11:42:08');
  assert.equal(live.Valid,'Incomplete');
});

test('reference fields require an exact match to the official audio bytes', async () => {
  const audio=await readFile(new URL('../frontend/assets/audio/radio-sample-id.mp3',import.meta.url));
  const reference=await radioAudioReference(new File([audio],'renamed-example.mp3'));
  assert.deepEqual(reference.fields,{Unit:'DT2901',EXC:'EX4040',Load:'3',Material:'OB',Time:'11:42:08'});
  assert.ok(matchesAudioReference(reference.fields,reference));
  assert.ok(!matchesAudioReference({...reference.fields,Unit:'DT2910'},reference));
  audio[audio.length-1]^=1;
  assert.equal(await radioAudioReference(new File([audio],'radio-sample-id.mp3')),null);
});
