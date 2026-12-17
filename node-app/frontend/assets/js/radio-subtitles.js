import { createFileTranscriber } from './radio-file-stt.js';
import { measure } from './radio-noise.js';

const LISTENING = {tone:'valid',label:'Mendengarkan',message:'Ucapan tampil di subtitle dan Production Data saat dikenali.'};
const PREPARING = {tone:'warning',label:'Menyiapkan model',message:'Menyiapkan subtitle di browser. Ucapanmu tetap ditangkap.'};
const SAMPLE_RATE = 16000;
const SUBTITLE_HEAD_START_MS = 8000;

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

export function createWhisperSubtitles({context,language,publish,onTransmission,getPrompt}) {
  const rate = context.sampleRate;
  const signal = new AbortController().signal;
  const finals = [];
  const previews = createFileTranscriber(signal, update => {
    if (update.type === 'download') publish({...PREPARING,message:'Mengunduh model subtitle · ' + update.progress + '%'});
  },{profile:'subtitle'});
  const transcriber = createFileTranscriber(signal, update => {
    if (update.type === 'download' && finals.length && previewReady) {
      publish({...LISTENING,message:'Menyiapkan hasil akhir · ' + update.progress + '%'});
    }
  });
  let preRoll = [];
  let floor = -69;
  let clip;
  let latest;
  let previewFinal;
  let caption;
  let source;
  let input;
  let capturing = true;
  let finalStarted = false;
  let finalWarmup;
  let finalReady = false;
  let finalBusy = false;
  let previewReady = false;
  let previewUnavailable = false;
  let previewBusy = false;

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
    if (capturing) return;
    if (!previewBusy && !previewFinal) previews.close();
    if (!finalBusy && !finals.length) {
      clearTimeout(finalWarmup);
      transcriber.close();
    }
  }

  function fail(error) {
    if (!capturing && !finals.length && error.name === 'AbortError') return;
    disconnect();
    finals.length = 0;
    clip = undefined;
    previewFinal = undefined;
    clearTimeout(finalWarmup);
    previews.close();
    transcriber.close();
    publish({tone:'warning',label:'Transkripsi berhenti',message:error.message,interim:''});
  }

  function stage(final) {
    if (final.finished || !final.preview || final.staged === final.preview) return;
    final.staged = final.preview;
    onTransmission({text:final.preview,receivedAt:final.receivedAt,captureId:final.id,provisional:true});
  }

  function enqueueFinal() {
    if (clip?.voiced >= 2) {
      clip.length = Math.min(clip.length,clip.lastVoice + Math.round(rate * 0.25));
      clip.ended = true;
      finals.push(clip);
      if (!previewUnavailable) previewFinal = clip;
      stage(clip);
      if (caption === clip) {
        caption = undefined;
        publish({interim:''});
      }
    }
    clip = undefined;
    if (finals.length >= 24) {
      disconnect();
      previewFinal = undefined;
      previews.close();
      publish({tone:'warning',label:'Menyelesaikan transkripsi',message:'Antrean penuh. Tunggu hasil dari audio yang sudah ditangkap, lalu nyalakan mic kembali.'});
    }
  }

  async function processFinal() {
    if (finalBusy || !finalReady) return;
    const final = finals.shift();
    if (!final) return closeWhenDone();
    finalBusy = true;
    if (capturing && previewReady && !clip) {
      publish({tone:'warning',label:'Menyelesaikan',message:'Menyiapkan baris Production Data…'});
    }
    try {
      const samples = await whisperSamples(final,final.length,rate);
      const maxTokens = Math.min(96,Math.ceil(final.length * 5 / rate) + 16);
      const text = await transcriber.transcribeSamples(samples,language,{
        allowEmpty:true,maxTokens,prompt:getPrompt(final.preview),
      });
      final.finished = true;
      const fullText = text || final.preview;
      if (fullText) onTransmission({text:fullText,receivedAt:final.receivedAt,captureId:final.id});
      if (caption === final) {
        caption = undefined;
        publish({interim:''});
      }
      if (capturing && previewReady) publish(LISTENING);
    } catch (error) {
      fail(error);
    } finally {
      finalBusy = false;
      void processFinal();
    }
  }

  function previewFailed(error) {
    previewReady = false;
    previewUnavailable = true;
    previewFinal = undefined;
    previews.close();
    if (capturing && error.name !== 'AbortError') publish({
      tone:'warning',label:'Transkripsi aktif',message:'Subtitle sementara tidak tersedia. Hasil akhir tetap masuk Production Data.',interim:'',
    });
  }

  async function processPreview() {
    if (previewBusy || !previewReady) return closeWhenDone();
    const ended = previewFinal;
    previewFinal = undefined;
    // A pause adds samples without adding speech. Use the last voiced sample
    // to avoid decoding the same sentence again when it leaves the buffer.
    const needsEnding = ended && !ended.finished && (!ended.preview || ended.lastVoice - ended.previewed >= rate * 0.35);
    const canPreview = clip?.voiced >= 2 && clip.lastVoice - clip.previewed >= rate * (clip.previewed ? 1.7 : 1.3);
    const next = needsEnding ? ended : canPreview ? clip : undefined;
    if (!next) return closeWhenDone();
    const length = Math.min(next.length,next.lastVoice + Math.round(rate * 0.25));
    next.previewed = next.lastVoice;
    previewBusy = true;
    try {
      const samples = await whisperSamples(next,length,rate);
      if (!capturing && !next.ended) return;
      const maxTokens = Math.min(96,Math.ceil(length * 6 / rate) + 12);
      const text = await previews.transcribeSamples(samples,language,{allowEmpty:true,maxTokens});
      if (!next.finished && text) {
        next.preview = text;
        if (!next.ended && capturing && latest === next) {
          caption = next;
          publish({...LISTENING,interim:text});
        }
        stage(next);
      }
    } catch (error) {
      previewFailed(error);
    } finally {
      previewBusy = false;
      void processPreview();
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
        lastVoice:0,voiced:0,previewed:0,receivedAt:new Date(),id:Symbol()};
      latest = clip;
      preRoll = [];
    }
    clip.chunks.push(samples);
    clip.length += samples.length;
    if (voiced) {
      clip.lastVoice = clip.length;
      clip.voiced++;
    }
    if (clip.length - clip.lastVoice >= rate * 1.65 || clip.length >= rate * 20) enqueueFinal();
    void processPreview();
    void processFinal();
  }

  function prepareFinal() {
    clearTimeout(finalWarmup);
    if (finalStarted || (!capturing && !finals.length)) return;
    finalStarted = true;
    void transcriber.prepare().then(() => {
      finalReady = true;
      void processFinal();
    }).catch(fail);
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
    // Give the small subtitle download priority without blocking the final
    // model indefinitely if its network request stalls.
    finalWarmup = setTimeout(prepareFinal,SUBTITLE_HEAD_START_MS);
    void previews.prepare().then(() => {
      previewReady = true;
      if (capturing) publish(LISTENING);
      void processPreview();
    }).catch(previewFailed).then(prepareFinal);
  }

  return {start,stop() {
    disconnect();
    enqueueFinal();
    void processFinal();
    void processPreview();
    closeWhenDone();
  }};
}
