import { createFileTranscriber } from './radio-file-stt.js';
import { measure } from './radio-noise.js';

const LISTENING = {tone:'valid',label:'Mendengarkan',message:'Subtitle diperbarui saat bicara. Hasil akhir langsung masuk Production Data.'};
const PREPARING = {tone:'warning',label:'Menyiapkan model',message:'Menyiapkan transkripsi di browser. Ucapanmu tetap ditangkap.'};
const SAMPLE_RATE = 16000;

async function whisperSamples(clip, length, rate) {
  const OfflineContext = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  const offline = new OfflineContext(1,Math.ceil(length * SAMPLE_RATE / rate),SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = offline.createBuffer(1,length,rate);
  const samples = source.buffer.getChannelData(0);
  let offset = 0;
  for (const chunk of clip.chunks) {
    const portion = chunk.subarray(0,length - offset);
    samples.set(portion,offset);
    offset += portion.length;
    if (offset >= length) break;
  }
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak,Math.abs(sample));
  const gain = Math.min(16,0.65 / Math.max(peak,0.001));
  if (gain > 1) {
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  }
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0).slice();
}

export function createWhisperSubtitles({context,language,publish,onTransmission}) {
  const rate = context.sampleRate;
  const signal = new AbortController().signal;
  const transcriber = createFileTranscriber(signal, update => {
    if (update.type === 'download') publish({...PREPARING,message:'Mengunduh model transkripsi · ' + update.progress + '%'});
  });
  const finals = [];
  let preRoll = [];
  let floor = -69;
  let clip;
  let caption;
  let source;
  let input;
  let capturing = true;
  let ready = false;
  let busy = false;

  function disconnect() {
    capturing = false;
    source?.disconnect();
    if (input) {
      input.port.onmessage = null;
      input.port.close();
      input.disconnect();
    }
  }

  function closeWhenDone() {
    if (!capturing && !busy && !finals.length) transcriber.close();
  }

  function fail(error) {
    if (!capturing && !finals.length && error.name === 'AbortError') return;
    disconnect();
    finals.length = 0;
    clip = undefined;
    transcriber.close();
    publish({tone:'warning',label:'Transkripsi berhenti',message:error.message,interim:''});
  }

  function enqueueFinal() {
    if (clip?.voiced >= 2) {
      clip.length = Math.min(clip.length,clip.lastVoice + Math.round(rate * 0.25));
      finals.push(clip);
    }
    clip = undefined;
    if (finals.length >= 24) {
      disconnect();
      publish({tone:'warning',label:'Menyelesaikan transkripsi',message:'Antrean penuh. Tunggu hasil dari audio yang sudah ditangkap, lalu nyalakan mic kembali.'});
    }
  }

  async function processNext() {
    if (busy || !ready) return;
    const final = finals.shift();
    const canPreview = clip?.voiced >= 2 && clip.length - clip.previewed >= rate * 1.4 &&
      clip.length - clip.lastVoice <= rate * 0.5;
    const next = final || (canPreview ? clip : undefined);
    if (!next) return closeWhenDone();
    const length = next.length;
    busy = true;
    if (!final) next.previewed = length;
    try {
      const samples = await whisperSamples(next,length,rate);
      const text = await transcriber.transcribeSamples(samples,language,{allowEmpty:true});
      if (final) {
        const fullText = text || final.preview;
        if (fullText) onTransmission({text:fullText,receivedAt:final.receivedAt});
        if (caption === final) {
          caption = undefined;
          publish({interim:''});
        }
      } else if (clip === next && text) {
        next.preview = text;
        caption = next;
        publish({...LISTENING,interim:text});
      }
    } catch (error) {
      fail(error);
    } finally {
      busy = false;
      void processNext();
    }
  }

  function receive({data:samples}) {
    const {db} = measure(samples);
    const voiced = db >= Math.max(-68,Math.min(-46,floor + 9));
    if (!clip && !voiced) {
      floor = Math.max(-78,Math.min(-48,Math.min(db,floor + (db - floor) * 0.08)));
      preRoll.push(samples);
      if (preRoll.length > 3) preRoll.shift();
      return;
    }
    if (!clip) {
      clip = {chunks:preRoll,length:preRoll.reduce((total,part) => total + part.length,0),
        lastVoice:0,voiced:0,previewed:0,receivedAt:new Date()};
      preRoll = [];
    }
    clip.chunks.push(samples);
    clip.length += samples.length;
    if (voiced) {
      clip.lastVoice = clip.length;
      clip.voiced++;
    }
    if (clip.length - clip.lastVoice >= rate * 1.65 || clip.length >= rate * 20) enqueueFinal();
    void processNext();
  }

  async function start(track) {
    publish({...PREPARING,interim:''});
    const url = new URL('./radio-pcm-worklet.js',import.meta.url);
    url.search = new URL(import.meta.url).search;
    await context.audioWorklet.addModule(url);
    if (!capturing) return;
    await context.resume();
    if (!capturing) return;
    source = context.createMediaStreamSource(new MediaStream([track]));
    input = new AudioWorkletNode(context,'radio-input',{channelCount:1,channelCountMode:'explicit'});
    input.port.onmessage = receive;
    source.connect(input);
    input.connect(context.destination);
    try {
      await transcriber.prepare();
      ready = true;
      if (capturing) publish(LISTENING);
      void processNext();
    } catch (error) {
      fail(error);
    }
  }

  return {start,stop() {
    disconnect();
    enqueueFinal();
    void processNext();
    closeWhenDone();
  }};
}
