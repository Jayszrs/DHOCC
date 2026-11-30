const EQUIPMENT_CODE = /^(?:DT|EXC?)\d{4,6}$/;
const MAX_CODES = 12;
const COMMON_TERMS = ['unit', 'excavator', 'load', 'material', 'overburden', 'coal', 'O B', 'D T', 'E X'];

export function createRadioVocabulary(account) {
  const cache = new Map();
  const keyFor = (site, language) => 'dhocc.radio.vocabulary.v1:' + JSON.stringify([account, site, language]);

  function read(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(saved) ? saved.filter(code => typeof code === 'string' && EQUIPMENT_CODE.test(code)).slice(0, MAX_CODES) : [];
    } catch {
      return [];
    }
  }

  function codes(key) {
    return cache.get(key) ?? read(key);
  }

  return {
    hints(site, language) {
      const terms = language === 'en' ? COMMON_TERMS : [...COMMON_TERMS, 'ritase', 'batu bara'];
      const equipment = codes(keyFor(site, language)).flatMap(code => {
        const [, prefix, digits] = code.match(/^(\D+)(\d+)$/);
        return [code, [...prefix, ...digits].join(' ')];
      });
      return [...terms.map(phrase => [phrase, 2]), ...equipment.map(phrase => [phrase, 3])];
    },
    remember(site, language, record) {
      const key = keyFor(site, language);
      const confirmed = [record.Unit, record.EXC].filter(code => EQUIPMENT_CODE.test(code));
      if (!confirmed.length) return;
      const next = [...new Set([...confirmed, ...codes(key)])].slice(0, MAX_CODES);
      try {
        localStorage.setItem(key, JSON.stringify(next));
        cache.delete(key);
      }
      catch { cache.set(key, next); }
    },
  };
}
