const SAMPLE_RATE = 16000;
const MAX_DURATION_SECONDS = 20 * 60;

async function decode(file) {
  const OfflineContext = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  if (!OfflineContext || !window.Worker || !window.WebAssembly) {
    throw new Error('Browser ini belum mendukung transkripsi audio di perangkat. Coba Chrome desktop terbaru.');
  }
  const decoder = new OfflineContext(1,1,SAMPLE_RATE);
  let buffer;
  try { buffer = await decoder.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error('Browser tidak dapat membaca rekaman ini. Coba simpan sebagai MP3 atau WAV, lalu pilih ulang.'); }
  if (!buffer.length) throw new Error('Rekaman ini kosong.');
  if (buffer.duration > MAX_DURATION_SECONDS) {
    throw new Error('Transkripsi di perangkat mendukung rekaman hingga 20 menit per file.');
  }
  if (buffer.numberOfChannels === 1) return buffer.getChannelData(0).slice();
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel);
    for (let index = 0; index < mono.length; index += 1) mono[index] += samples[index] / buffer.numberOfChannels;
  }
  return mono;
}

export function createFileTranscriber(signal, onProgress, { profile = 'recording' } = {}) {
  let worker;
  let pending;

  function close() {
    worker?.terminate();
    worker = undefined;
    if (pending) {
      pending.reject(signal.reason || new DOMException('Transkripsi dibatalkan.','AbortError'));
      pending = undefined;
    }
    signal.removeEventListener('abort',close);
  }
  signal.addEventListener('abort',close,{once:true});

  function openWorker() {
    const path = new URL('./radio-file-worker.js',import.meta.url);
    path.search = new URL(import.meta.url).search;
    const instance = new Worker(path,{type:'module'});
    instance.addEventListener('message',({data}) => {
      if (!pending) return;
      if (data.type === 'download' || data.type === 'transcribing') {
        onProgress(data);
        return;
      }
      const current = pending;
      pending = undefined;
      if (data.type === 'result') current.resolve(data.text);
      else current.reject(new Error(data.message));
    });
    instance.addEventListener('error',event => {
      if (event.message) console.error('Radio transcription worker:',event.message);
      const current = pending;
      pending = undefined;
      worker?.terminate();
      worker = undefined;
      current?.reject(new Error('Mesin transkripsi gagal dibuka. Muat ulang halaman lalu coba lagi.'));
    });
    return instance;
  }

  function send(message, transfer = []) {
    signal.throwIfAborted();
    worker ??= openWorker();
    return new Promise((resolve,reject) => {
      pending = {resolve,reject};
      worker.postMessage({...message,profile},transfer);
    });
  }

  function transcribeSamples(samples,language,{allowEmpty = false, maxTokens, prompt} = {}) {
    return send({samples,language,allowEmpty,maxTokens,prompt},[samples.buffer]);
  }

  async function prepare() {
    const threads = profile === 'recording' && globalThis.crossOriginIsolated
      ? Math.max(1,Math.min(4,Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1;
    try {
      await send({type:'prepare',threads});
    } catch (error) {
      if (threads === 1 || error.name === 'AbortError') throw error;
      worker?.terminate();
      worker = undefined;
      await send({type:'prepare',threads:1});
    }
  }

  return {
    close,
    prepare,
    transcribeSamples,
    async transcribe(file,language,options) {
      signal.throwIfAborted();
      const samples = await decode(file);
      return transcribeSamples(samples,language,options);
    },
  };
}
