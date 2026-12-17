import { REQUIRED_FIELDS, extractProductionFields } from './radio-record.js';

const EQUIPMENT_CODE = /^(?:DT|EXC?)\d{4,6}$/;
const MAX_CODES = 12;
const MAX_CORRECTIONS = 32;
const COMMON_TERMS = ['dispatcher', 'unit', 'excavator', 'load', 'material', 'overburden', 'coal', 'O B', 'D T', 'E X'];
const RADIO_TERM = /\b(?:dispatcher|unit|excavator|ekskavator|load|material|ritase|muatan|overburden|coal|batu\s*bara|dt\d+|exc?\d+)\b/i;
const words = text => (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
const keyText = text => words(text).join(' ');

function equipmentAlias(original, corrected) {
  const before = words(original);
  const after = words(corrected);
  while (before.length && after.length && before[0] === after[0]) {
    before.shift();
    after.shift();
  }
  while (before.length && after.length && before.at(-1) === after.at(-1)) {
    before.pop();
    after.pop();
  }
  const from = before.join(' ');
  const to = after.join('').toUpperCase();
  if (!before.length || before.length > 5 || !EQUIPMENT_CODE.test(to) ||
    EQUIPMENT_CODE.test(from.replaceAll(' ','').toUpperCase()) ||
    from.replace(/\D/g,'') !== to.replace(/\D/g,'')) return null;
  return {from,to};
}

export function createRadioVocabulary(account, storage) {
  const cache = new Map();
  const store = () => storage ?? globalThis.localStorage;
  const keyFor = (site, language) => 'dhocc.radio.vocabulary.v1:' + JSON.stringify([account, site, language]);

  function read(key) {
    if (cache.has(key)) return cache.get(key);
    let saved;
    try {
      saved = JSON.parse(store()?.getItem(key) ?? 'null');
    } catch { /* Keep a session vocabulary if browser storage is unavailable. */ }
    const codes = Array.isArray(saved) ? saved : saved?.codes;
    const validPairs = pairs => Array.isArray(pairs) ? pairs.filter(pair => typeof pair?.from === 'string' &&
      typeof pair.to === 'string' && pair.from && pair.from.length <= 300 && pair.to.length <= 300).slice(0,MAX_CORRECTIONS) : [];
    const data = {
      codes:Array.isArray(codes) ? codes.filter(code => typeof code === 'string' && EQUIPMENT_CODE.test(code)).slice(0,MAX_CODES) : [],
      corrections:validPairs(saved?.corrections),
      aliases:validPairs(saved?.aliases).filter(({from,to}) => keyText(from) === from && EQUIPMENT_CODE.test(to)),
    };
    cache.set(key,data);
    return data;
  }

  return {
    hints(site, language) {
      const terms = language === 'en' ? COMMON_TERMS : [...COMMON_TERMS, 'ritase', 'batu bara'];
      const equipment = read(keyFor(site, language)).codes.flatMap(code => {
        const [, prefix, digits] = code.match(/^(\D+)(\d+)$/);
        return [code, [...prefix, ...digits].join(' ')];
      });
      return [...terms.map(phrase => [phrase, 2]), ...equipment.map(phrase => [phrase, 3])];
    },
    prompt(site, language, preview) {
      if (preview && !RADIO_TERM.test(preview)) return '';
      const terms = language === 'en' ? 'Dispatcher, unit, excavator, load, material, overburden, coal.' :
        'Dispatcher, unit, excavator, ritase, material, overburden, batu bara.';
      return [terms,...read(keyFor(site, language)).codes.slice(0,6)].join(' ');
    },
    correct(site, language, transcript) {
      const {corrections,aliases} = read(keyFor(site, language));
      const normalized = keyText(transcript);
      const exact = corrections.find(pair => pair.from === normalized);
      if (exact) return exact.to;
      return aliases.reduce((text,{from,to}) => {
        const pattern = new RegExp('(?<![\\p{L}\\p{N}])' + from.split(' ').join('[\\s.:-]+') + '(?![\\p{L}\\p{N}])','giu');
        return text.replace(pattern,to);
      },transcript);
    },
    remember(site, language, record, original, corrected) {
      const key = keyFor(site, language);
      const data = read(key);
      const confirmed = [record.Unit, record.EXC].filter(code => EQUIPMENT_CODE.test(code));
      data.codes = [...new Set([...confirmed, ...data.codes])].slice(0,MAX_CODES);
      const from = keyText(original);
      const to = corrected.trim();
      if (from && to && from.length <= 300 && to.length <= 300) {
        const recognized = extractProductionFields(original);
        const revised = extractProductionFields(to);
        const changedField = REQUIRED_FIELDS.some(field => recognized[field] && recognized[field] !== revised[field]);
        data.corrections = data.corrections.filter(pair => pair.from !== from);
        if (!changedField && from !== keyText(to)) data.corrections.unshift({from,to});
        data.corrections = data.corrections.slice(0,MAX_CORRECTIONS);
        const alias = equipmentAlias(original,to);
        if (alias) data.aliases = [alias,...data.aliases.filter(pair => pair.from !== alias.from)].slice(0,MAX_CORRECTIONS);
      }
      try { store()?.setItem(key,JSON.stringify(data)); }
      catch { /* The correction is still available in this session. */ }
    },
  };
}
