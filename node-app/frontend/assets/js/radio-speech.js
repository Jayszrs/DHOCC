import { createFileTranscriber } from './radio-file-stt.js';
import { createHourlyRecorder } from './radio-hourly.js';
import { createWhisperSubtitles } from './radio-subtitles.js';

const IDLE = { tone:'', label:'Siap', message:'Klik Mulai transkripsi, lalu bicara ke mikrofon.', interim:'' };
const ERRORS = {
  'language-not-supported':'Paket pengenalan bahasa ini belum tersedia di browser.',
  'audio-capture':'Browser kehilangan akses ke input audio. Sambungkan kembali receiver.',
  'not-allowed':'Browser menolak pengenalan suara. Periksa izin situs dan coba lagi.',
  'service-not-allowed':'Pengenalan suara di perangkat diblokir oleh browser atau kebijakan perangkat.',
};

export function createLiveSpeech({ onState, onTransmission, getHints, getPrompt }) {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  let generation = 0;
  let engine;
  let restartTimer;
  let finalizeTimer;
  let pending = [];
  let draft = '';
  let tail = [];
  let captureId;
  let beganAt;
  let local;
  let metadata;
  let state = IDLE;
  let useHints = true;

  function publish(next) {
    state = {...state,...next};
    onState(state);
  }

  function flush() {
    clearTimeout(finalizeTimer);
    const receivedAt = beganAt ?? new Date();
    if (draft) {
      const primary = pending.map(segment => segment.text).concat(tail);
      const alternatives = pending.flatMap((segment, index) => segment.alternatives.map(text => {
        const candidate = primary.slice();
        candidate[index] = text;
        return candidate.join(' ');
      }));
      onTransmission({text:draft,alternatives,receivedAt,metadata,captureId});
    }
    pending = [];
    draft = '';
    tail = [];
    captureId = undefined;
    beganAt = undefined;
    if (state.interim) publish({interim:''});
  }

  function stop() {
    generation += 1;
    clearTimeout(restartTimer);
    flush();
    const active = engine;
    engine = undefined;
    active?.abort();
    local?.stop();
    local = undefined;
    publish(IDLE);
  }

  function fail(message) {
    publish({tone:'warning',label:'Transkripsi berhenti',message,interim:''});
  }

  function fallback(track, language, capture, token) {
    if (token !== generation || track.readyState !== 'live' || local) return;
    const captureMetadata = metadata;
    const options = {
      language,
      getPrompt: preview => getPrompt(captureMetadata.site,language,preview),
      onTransmission: result => onTransmission({...result,metadata:captureMetadata}),
      publish: state => { if (token === generation) publish(state); },
    };
    function startClips() {
      local = whisperSpeech({...options,hasMeter:capture.hasMeter});
      try { local.start(track); }
      catch (error) { fail(error.message); }
    }
    if (!capture.context?.audioWorklet || !window.AudioWorkletNode ||
      !(window.OfflineAudioContext ?? window.webkitOfflineAudioContext)) {
      startClips();
      return;
    }
    const subtitles = createWhisperSubtitles({...options,context:capture.context});
    local = subtitles;
    void subtitles.start(track).catch(() => {
      if (local !== subtitles || token !== generation) return;
      subtitles.stop();
      startClips();
    });
  }

  function listen(track, language, lang, capture, token) {
    if (token !== generation || track.readyState !== 'live') return;
    let session;
    try {
      session = new Recognition();
      session.lang = lang;
      session.processLocally = true;
      session.continuous = true;
      session.interimResults = true;
      session.maxAlternatives = 3;
    } catch {
      fallback(track,language,capture,token);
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
        message:'Subtitle muncul saat bicara. Hasil akhir langsung masuk Production Data.',interim:'',
      });
    };
    session.onspeechstart = () => {
      if (!current()) return;
      clearTimeout(finalizeTimer);
      beganAt ??= new Date();
    };
    session.onspeechend = () => {
      if (!current() || !pending.length) return;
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
        pending.push({text, alternatives});
      }
      const interim = [...pending.map(segment => segment.text), ...temporary].join(' ');
      publish({interim});
      if (interim) {
        beganAt ??= new Date();
        captureId ??= Symbol();
        draft = interim;
        tail = temporary;
        onTransmission({text:interim,receivedAt:beganAt,metadata,captureId,provisional:true});
      }
      clearTimeout(finalizeTimer);
      if (pending.length) finalizeTimer = setTimeout(flush, temporary.length ? 3500 : 700);
    };
    session.onerror = event => {
      if (!current() || event.error === 'no-speech') return;
      if (event.error === 'phrases-not-supported' && biased) {
        useHints = false;
        return;
      }
      retry = false;
      flush();
      if (event.error === 'not-allowed' || event.error === 'audio-capture') fail(ERRORS[event.error]);
      else fallback(track,language,capture,token);
    };
    session.onend = () => {
      if (!current()) return;
      engine = undefined;
      flush();
      beganAt = undefined;
      if (retry && track.readyState === 'live') {
        restartTimer = setTimeout(() => listen(track,language,lang,capture,token), 300);
      }
    };
    try { session.start(track); }
    catch {
      engine = undefined;
      fallback(track,language,capture,token);
    }
  }

  async function start(track, language, capture, captureMetadata) {
    stop();
    metadata = captureMetadata;
    useHints = true;
    const token = generation;
    const lang = language === 'en' ? 'en-US' : 'id-ID';
    if (Recognition?.available && 'processLocally' in Recognition.prototype) {
      publish({tone:'warning',label:'Menyiapkan',message:'Memeriksa paket bahasa di perangkat…'});
      let available;
      try { available = await Recognition.available({langs:[lang],processLocally:true,quality:'dictation'}); }
      catch { /* Use the local audio model if the browser cannot check the language pack. */ }
      if (available === 'available') return listen(track,language,lang,capture,token);
    }
    fallback(track,language,capture,token);
  }

  return { start, stop, audioLevel:db => local?.audioLevel?.(db) };
}

function whisperSpeech({ language, hasMeter, onTransmission, publish, getPrompt }) {
  const listening = {tone:'valid',label:'Mendengarkan',message:'Hasil ditampilkan setelah jeda bicara. Penggunaan pertama menyiapkan model transkripsi di browser.',interim:''};
  const signal = new AbortController().signal;
  let recording = true;
  let failed = false;
  let firstVoiceAt = 0;
  let lastVoiceAt = 0;
  let voicedSamples = 0;
  let queued = 0;
  let pending = Promise.resolve();
  const transcriber = createFileTranscriber(signal, update => publish({
    tone:'warning', interim:'',
    label:update.type === 'download' ? 'Menyiapkan model' : 'Mentranskripsi',
    message:update.type === 'download' ? 'Mengunduh model transkripsi di browser · ' + update.progress + '%' : 'Mengubah ucapan menjadi teks…',
  }));

  function stop() {
    recording = false;
    recorder.stop();
  }

  function fail(message) {
    failed = true;
    stop();
    publish({tone:'warning',label:'Transkripsi berhenti',message,interim:''});
  }

  const recorder = createHourlyRecorder({
    clipMs:20000,
    onError:fail,
    onState(state) { if (!state.active) void pending.then(() => transcriber.close()); },
    onClip(clip) {
      const receivedAt = new Date(firstVoiceAt || clip.startedAt);
      const hasVoice = !hasMeter || voicedSamples >= 2;
      firstVoiceAt = lastVoiceAt = voicedSamples = 0;
      if (hasVoice && !failed) {
        if (queued >= 40) fail('Antrean transkripsi penuh. Tunggu hasil yang sudah masuk lalu mulai ulang audio.');
        else {
          queued++;
          pending = pending.then(async () => {
            try {
              const file = new File([clip.blob],'live-radio.' + clip.extension,{type:clip.blob.type});
              const text = await transcriber.transcribe(file,language,{allowEmpty:true,prompt:getPrompt()});
              if (text) onTransmission({text,receivedAt});
            } catch (error) {
              fail(error.message);
            } finally {
              queued--;
              if (recording && !queued) publish(listening);
            }
          });
        }
      }
    },
  });

  return {
    start(track) {
      recorder.start(track,{});
      if (!failed) publish(listening);
    },
    stop,
    audioLevel(db) {
      if (!recording) return;
      const now = Date.now();
      if (db >= -60) {
        firstVoiceAt ||= now;
        lastVoiceAt = now;
        voicedSamples++;
      } else if (voicedSamples && now - lastVoiceAt >= 1650) {
        recorder.cut();
      }
    },
  };
}
