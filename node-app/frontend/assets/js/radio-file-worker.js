import { env, pipeline } from './vendor/radio-asr-3.8.1/transformers.min.js';

const MODELS = {
  recording:['Xenova/whisper-small','2d67713f236afa48a18992566e7647f6ca848e13'],
  live:['Xenova/whisper-base','64da57285918e20ea79ea5c88eed7197933abaa8'],
  subtitle:['Xenova/whisper-tiny','5332fcc35e32a33b86612b9a57a89be7906102b1'],
};
env.allowLocalModels = false;
env.useBrowserCache = typeof caches !== 'undefined';
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/radio-asr-3.8.1/', import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;

let transcriber;
function prepareModel([model,revision]) {
  transcriber ??= pipeline('automatic-speech-recognition',model,{
    revision, dtype:'q8', device:'wasm',
    progress_callback(event) {
      if (event.status === 'progress' && event.total >= 1000000) {
        self.postMessage({type:'download', part:event.file, progress:Math.floor(event.progress)});
      }
    },
  }).catch(error => {
    transcriber = undefined;
    throw error;
  });
  return transcriber;
}

self.addEventListener('message',async ({data}) => {
  let recognize;
  try { recognize = await prepareModel(MODELS[data.profile] ?? MODELS.recording); }
  catch (error) {
    console.error('Radio transcription model could not load:',error);
    self.postMessage({type:'error',message:'Model transkripsi gagal dimuat. Periksa internet, lalu coba Mulai transkripsi lagi.'});
    return;
  }
  if (data.type === 'prepare') {
    self.postMessage({type:'result'});
    return;
  }
  self.postMessage({type:'transcribing'});
  try {
    const result = await recognize(data.samples,{
      language:data.language === 'en' ? 'en' : 'id',
      task:'transcribe', chunk_length_s:30, stride_length_s:5,
      ...(data.maxTokens ? {max_new_tokens:data.maxTokens} : {}),
    });
    const text = result.text?.trim() || '';
    if (!text && !data.allowEmpty) {
      self.postMessage({type:'error',message:'Ucapan belum terdeteksi di rekaman ini.'});
      return;
    }
    self.postMessage({type:'result',text:text.slice(0,10000)});
  } catch (error) {
    console.error('Radio file could not be transcribed:',error);
    self.postMessage({type:'error',message:'Rekaman gagal ditranskripsi. Coba lagi dengan rekaman yang lebih pendek.'});
  }
});
