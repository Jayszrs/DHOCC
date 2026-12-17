import { env, pipeline } from './vendor/radio-asr-3.8.1/transformers.min.js';

const MODELS = {
  recording:['Xenova/whisper-small','2d67713f236afa48a18992566e7647f6ca848e13'],
  subtitle:['Xenova/whisper-tiny','5332fcc35e32a33b86612b9a57a89be7906102b1'],
};
env.allowLocalModels = false;
env.useBrowserCache = typeof caches !== 'undefined';
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/radio-asr-3.8.1/', import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;

let transcriber;
function prepareModel([model,revision], threads) {
  if (!transcriber && self.crossOriginIsolated && Number.isInteger(threads)) {
    env.backends.onnx.wasm.numThreads = Math.min(4,Math.max(1,threads));
  }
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

async function recognizeSpeech(recognize, data) {
  const language = data.language === 'en' ? 'en' : 'id';
  const settings = {language,task:'transcribe',chunk_length_s:30,stride_length_s:5,
    ...(data.maxTokens ? {max_new_tokens:data.maxTokens} : {})};
  const prompt = typeof data.prompt === 'string' ? data.prompt.trim().slice(0,200) : '';
  if (prompt && data.samples.length <= 480000) {
    try {
      const {tokenizer,processor,model} = recognize;
      const tokenize = text => tokenizer.encode(text,{add_special_tokens:false});
      const start = tokenize('<|startofprev|>');
      const controls = tokenize('<|startoftranscript|><|' + language + '|><|transcribe|><|notimestamps|>');
      if (start.length !== 1 || controls.length !== 4) throw new Error('Unexpected Whisper context tokens');
      const decoder_input_ids = [
        ...start,
        ...tokenize(' ' + prompt).slice(-56),
        ...controls,
      ];
      const inputs = await processor(data.samples);
      const generated = await model.generate({inputs:inputs.input_features,...settings,decoder_input_ids});
      // The decoder returns the context prefix as part of its output tokens.
      const tokens = generated[0].tolist().slice(decoder_input_ids.length);
      return tokenizer.decode(tokens,{skip_special_tokens:true}).trim();
    } catch (error) {
      console.warn('Radio transcription context unavailable:',error);
    }
  }
  return (await recognize(data.samples,settings)).text?.trim() || '';
}

self.addEventListener('message',async ({data}) => {
  let recognize;
  try { recognize = await prepareModel(MODELS[data.profile] ?? MODELS.recording,data.threads); }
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
    const text = await recognizeSpeech(recognize,data);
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
