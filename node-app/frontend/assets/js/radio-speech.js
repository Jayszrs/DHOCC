const IDLE = { tone:'', label:'Siap', message:'Mulai dengarkan untuk mencatat percakapan produksi otomatis.', interim:'', offerInstall:false };
const ERRORS = {
  'language-not-supported':'Paket pengenalan bahasa ini belum tersedia di browser.',
  'audio-capture':'Browser kehilangan akses ke input audio. Sambungkan kembali receiver.',
  'not-allowed':'Browser menolak pengenalan suara. Periksa izin situs dan coba lagi.',
  'service-not-allowed':'Pengenalan suara di perangkat diblokir oleh browser atau kebijakan perangkat.',
};

export function createLiveSpeech({ onState, onTransmission, getHints }) {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  let generation = 0;
  let engine;
  let restartTimer;
  let finalizeTimer;
  let pending = [];
  let beganAt;
  let pendingInstall;
  let state = IDLE;
  let useHints = true;

  function publish(next) {
    state = {...state,...next};
    onState(state);
  }

  function flush() {
    clearTimeout(finalizeTimer);
    const receivedAt = beganAt ?? new Date();
    beganAt = undefined;
    if (!pending.length) {
      if (state.interim) publish({interim:''});
      return;
    }
    const segments = pending;
    pending = [];
    const primary = segments.map(segment => segment.text);
    const alternatives = segments.flatMap((segment, index) => segment.alternatives.map(text => {
      const candidate = primary.slice();
      candidate[index] = text;
      return candidate.join(' ');
    }));
    onTransmission({
      text:primary.join(' '), alternatives,
      confidence:Math.min(...segments.map(segment => segment.confidence)),
      receivedAt,
    });
    publish({interim:''});
  }

  function stop() {
    generation += 1;
    clearTimeout(restartTimer);
    flush();
    const active = engine;
    engine = undefined;
    active?.abort();
    pending = [];
    beganAt = undefined;
    pendingInstall = undefined;
    publish(IDLE);
  }

  function fail(message) {
    publish({tone:'warning',label:'Transkripsi berhenti',message,interim:'',offerInstall:false});
  }

  function listen(track, lang, quality, token) {
    if (token !== generation || track.readyState !== 'live') return;
    let session;
    try {
      session = new Recognition();
      session.lang = lang;
      session.processLocally = true;
      if ('quality' in session) session.quality = quality;
      session.continuous = true;
      session.interimResults = true;
      session.maxAlternatives = 3;
    } catch {
      fail('Browser ini belum bisa mengenali suara dari input receiver.');
      return;
    }
    let biased = false;
    if (useHints && 'phrases' in session && typeof window.SpeechRecognitionPhrase === 'function') {
      try {
        const hints = getHints();
        session.phrases = hints.map(([phrase, boost]) => new window.SpeechRecognitionPhrase(phrase, boost));
        biased = hints.length > 0;
      } catch {
        useHints = false;
      }
    }
    engine = session;
    let retry = true;
    let finalIndex = -1;
    const current = () => generation === token && engine === session;

    session.onstart = () => {
      if (current()) publish({
        tone:'valid',label:'Mencatat',
        message:'Ucapan dari receiver diubah menjadi record produksi.',interim:'',
      });
    };
    session.onspeechstart = () => {
      if (!current()) return;
      clearTimeout(finalizeTimer);
      beganAt ??= new Date();
    };
    session.onspeechend = () => {
      if (!current()) return;
      clearTimeout(finalizeTimer);
      finalizeTimer = setTimeout(flush, 1250);
    };
    session.onresult = event => {
      if (!current()) return;
      const temporary = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript?.trim();
        if (!text) continue;
        if (!result.isFinal) {
          temporary.push(text);
          continue;
        }
        if (i <= finalIndex) continue;
        finalIndex = i;
        beganAt ??= new Date();
        const alternatives = Array.from(result).slice(1, 3)
          .map(candidate => candidate.transcript?.trim()).filter(candidate => candidate && candidate !== text);
        pending.push({text, alternatives, confidence:Number(result[0].confidence) || 0});
      }
      const interim = [...pending.map(segment => segment.text), ...temporary].join(' ');
      publish({interim});
      clearTimeout(finalizeTimer);
      if (pending.length) finalizeTimer = setTimeout(flush, temporary.length ? 3500 : 1250);
    };
    session.onerror = event => {
      if (!current() || event.error === 'no-speech') return;
      if (event.error === 'phrases-not-supported' && biased) {
        useHints = false;
        return;
      }
      retry = false;
      flush();
      fail(ERRORS[event.error] || 'Pengenalan suara gagal. Hentikan audio lalu mulai lagi.');
    };
    session.onend = () => {
      if (!current()) return;
      engine = undefined;
      flush();
      beganAt = undefined;
      if (retry && track.readyState === 'live') {
        restartTimer = setTimeout(() => listen(track,lang,quality,token), 300);
      }
    };
    try { session.start(track); }
    catch {
      engine = undefined;
      fail('Input audio ini belum didukung untuk transkripsi. Coba gunakan Chrome desktop terbaru.');
    }
  }

  async function install() {
    const setup = pendingInstall;
    if (!setup) return;
    const {track,lang,token,options} = setup;
    publish({label:'Mengunduh paket bahasa',message:'Browser sedang menyiapkan pengenalan suara. Biarkan Live Radio terbuka.',offerInstall:false});
    try {
      const installed = await Recognition.install(options);
      if (token !== generation) return;
      if (installed) {
        pendingInstall = undefined;
        listen(track,lang,options.quality,token);
        return;
      }
    } catch {
      if (token !== generation) return;
    }
    publish({label:'Perlu paket bahasa',message:'Klik Siapkan transkripsi untuk mengunduh paket bahasa di browser.',offerInstall:true});
  }

  async function start(track, language) {
    stop();
    useHints = true;
    if (!track || !Recognition?.available || !Recognition.install ||
        !('processLocally' in Recognition.prototype)) {
      fail('Gunakan Chrome desktop terbaru dengan pengenalan suara di perangkat.');
      return;
    }
    const token = generation;
    const lang = language === 'en' ? 'en-US' : 'id-ID';
    const options = {langs:[lang],processLocally:true,quality:'dictation'};
    publish({tone:'warning',label:'Menyiapkan',message:'Memeriksa paket bahasa di perangkat…'});
    try {
      let availability = await Recognition.available(options);
      if (token !== generation) return;
      if (availability === 'unavailable') {
        options.quality = 'command';
        availability = await Recognition.available(options);
        if (token !== generation) return;
      }
      if (availability === 'unavailable') {
        fail('Paket bahasa tidak tersedia untuk pengenalan suara di perangkat ini.');
        return;
      }
      if (availability !== 'available') {
        pendingInstall = {track,lang,token,options};
        if (availability === 'downloading' || navigator.userActivation?.isActive) await install();
        else publish({label:'Perlu paket bahasa',message:'Siapkan paket bahasa sekali untuk mulai mencatat dari receiver.',offerInstall:true});
        return;
      }
      listen(track,lang,options.quality,token);
    } catch {
      if (token === generation) fail('Paket bahasa gagal diperiksa. Periksa dukungan browser lalu coba lagi.');
    }
  }

  return { start, stop, install };
}
