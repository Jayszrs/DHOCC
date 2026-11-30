import {presets,captureOptions,buildGraph} from './radio-noise.js';
const messages = {
  idle:'Gunakan headset saat memantau audio untuk menghindari umpan balik dari speaker.',
  requesting:'Izinkan akses input audio di browser.',
  playing:'Audio diputar langsung di perangkat ini.',
  muted:'Audio dibisukan. Input masih tersambung.',
  ready:'Input tersambung. Pilih Putar audio untuk mengaktifkan suara.',
  unsupported:'Gunakan browser dengan akses input audio melalui HTTPS atau localhost.',
};

function captureError(error) {
  const errors = {
    NotAllowedError:'Izin input ditolak. Izinkan akses mikrofon untuk situs ini, lalu coba lagi.',
    NotFoundError:'Input audio tidak ditemukan. Sambungkan receiver atau pilih input lain.',
    OverconstrainedError:'Input yang dipilih tidak tersedia. Pilih input lain.',
    NotReadableError:'Input tidak dapat dibuka. Coba tutup aplikasi lain yang menggunakannya.',
  };
  return errors[error.name] || 'Input audio gagal diaktifkan. Coba sambungkan ulang perangkat.';
}

function release(stream) {
  stream?.getTracks().forEach(track => track.stop());
}

export function createLiveMonitor(root, { icon, pauseRecordings, onInputStart, onInputStop }) {
  const output = root.querySelector('#radio-live-output');
  const media = navigator.mediaDevices;
  const supported = Boolean(media?.getUserMedia && 'srcObject' in output);
  const panel = () => root.querySelector('[data-live-input]');
  let stream;
  let phase = supported ? 'idle' : 'unsupported';
  let detail = '';
  let selected = '';
  let inputs = [];
  let generation = 0;
  let deviceRequest = 0;
  let lastSelect;
  let mode='mic',context,graph,meterState,filterStatus='',lastClip=0;
  let processing='live';

  function update() {
    const current = panel();
    if (!current) return;
    const device = current.querySelector('[data-monitor-device]');
    const toggle = current.querySelector('[data-monitor-toggle]');
    const sound = current.querySelector('[data-monitor-sound]');
    const badge = current.querySelector('[data-monitor-status]');
    const message = current.querySelector('[data-monitor-message]');
    const requesting = phase === 'requesting';
    const active = Boolean(stream);
    const playing = phase === 'playing';
    const muted = playing && output.muted;

    if (lastSelect !== device) {
      device.replaceChildren(
        new Option('Input bawaan perangkat',''),
        ...inputs.map(({ deviceId, label }, index) => new Option(label || 'Input audio ' + (index + 1),deviceId)),
      );
      device.value = selected;
      lastSelect = device;
    }
    device.disabled = !supported || requesting || active;
    const preset=current.querySelector('[data-noise-preset]');
    preset.value=mode; preset.disabled=!supported||requesting||active;
    const batchMode=current.querySelector('[data-processing-mode]');
    if(batchMode){batchMode.value=processing;batchMode.disabled=!supported||requesting||active;}
    current.querySelector('[data-noise-status]').textContent=filterStatus||'Pilih profil sebelum mulai.';
    updateMeter();
    toggle.disabled = !supported;
    toggle.classList.toggle('primary', !requesting && !active);
    toggle.classList.toggle('danger', requesting || active);
    toggle.innerHTML = icon(requesting ? 'close' : active ? 'stop' : 'play') +
      (requesting ? 'Batalkan' : active ? 'Hentikan audio' : 'Dengarkan langsung');

    sound.hidden = !playing && phase !== 'ready';
    sound.innerHTML = icon(playing && !muted ? 'mute' : 'volume') +
      (phase === 'ready' ? 'Putar audio' : muted ? 'Aktifkan suara' : 'Bisukan');

    const status = { idle:'Siap', requesting:'Menunggu izin', playing:muted ? 'Dibisukan' : 'Live',
      ready:'Tersambung', error:'Input gagal', unsupported:'Tidak tersedia' };
    badge.textContent = status[phase];
    badge.className = 'r-badge' + (playing && !muted ? ' valid' :
      phase === 'error' ? ' invalid' : requesting || phase === 'ready' ? ' warning' : '');
    const nextMessage = detail || messages[muted ? 'muted' : phase];
    if (message.textContent !== nextMessage) message.textContent = nextMessage;
  }

  function updateMeter(){
    const current=panel();if(!current)return;
    current.querySelector('[data-noise-meter]').value=meterState?Math.max(0,Math.min(60,meterState.db+60)):0;
    const label=current.querySelector('[data-noise-level]');
    label.textContent=meterState?Math.round(meterState.db)+' dBFS'+(meterState.clipped?' · clipping!':''):'— dBFS';
    label.classList.toggle('r-noise-clip',!!meterState?.clipped);
  }
  async function refreshDevices() {
    if (!supported || !media.enumerateDevices) return;
    const request = ++deviceRequest;
    try {
      const devices = await media.enumerateDevices();
      if (request !== deviceRequest) return;
      inputs = devices.filter(device => device.kind === 'audioinput' && device.deviceId &&
        device.deviceId !== 'default' && device.deviceId !== 'communications');
      // A browser can hide the list until the first successful permission request.
      if (!stream && inputs.length && selected && !inputs.some(device => device.deviceId === selected)) selected = '';
      lastSelect = null;
      update();
    } catch {
      // The system default is available even when the browser limits enumeration.
    }
  }

  function reset(nextPhase = 'idle', message = '') {
    generation += 1;
    if (stream) onInputStop();
    output.pause();
    output.srcObject = null;
    output.muted = false;
    graph?.close();graph=undefined;
    if(context&&context.state!=='closed')void context.close().catch(()=>{});
    context=undefined;meterState=undefined;filterStatus='';lastClip=0;
    release(stream);
    stream = undefined;
    phase = nextPhase;
    detail = message;
    update();
  }

  async function play(request) {
    try {
      await output.play();
      if (request !== generation) return;
      phase = 'playing';
    } catch (error) {
      if (request !== generation) return;
      if (error.name !== 'NotAllowedError') {
        reset('error','Audio tidak dapat diputar. Periksa perangkat dan coba lagi.');
        return;
      }
      phase = 'ready';
    }
    update();
  }

  async function start() {
    const request = ++generation;
    phase = 'requesting';
    detail = '';
    update();
    const audio=captureOptions(mode,selected);
    let ctx;
    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(AudioContextClass){ctx=new AudioContextClass();context=ctx;void ctx.resume().catch(()=>{});}
    }catch{ctx=undefined;}
    let captured;
    try {
      captured = await media.getUserMedia({ audio, video:false });
    } catch (error) {
      if (request === generation) {
        reset('error',captureError(error));
        void refreshDevices();
      }
      return;
    }
    if (request !== generation || !panel()) {
      release(captured);
      if(ctx&&ctx!==context&&ctx.state!=='closed')void ctx.close().catch(()=>{});
      return;
    }
    stream = captured;
    for (const track of captured.getAudioTracks()) {
      track.addEventListener('ended', () => {
        if (stream === captured) {
          reset('error','Input audio terputus. Sambungkan kembali receiver atau pilih input lain.');
          void refreshDevices();
        }
      });
    }
    pauseRecordings();
    const track=captured.getAudioTracks()[0];
    const browserNoise=track.getSettings?.().noiseSuppression===true;
    if(ctx?.state==='running'){
      try{graph=buildGraph(ctx,captured,mode,value=>{
        meterState=value;if(value.clipped)lastClip=Date.now();updateMeter();
      });}catch{/* Browser capture remains available. */}
    }
    const processed=graph?.stream||captured;
    filterStatus=mode==='raw'?'Raw · tanpa filter aplikasi':
      [browserNoise?'Noise suppression browser aktif':'Noise suppression browser tidak terkonfirmasi / nonaktif',
        graph?'Filter frekuensi + kompresor aktif':'Filter Web Audio tidak aktif'].join(' · ');
    output.muted=true;
    output.srcObject=processed;
    onInputStart(processed.getAudioTracks()[0],processing);
    void refreshDevices();
    await play(request);
  }

  function stop() {
    if (stream || phase === 'requesting') reset();
  }

  root.addEventListener('click', event => {
    if (event.target.closest('[data-monitor-toggle]') && supported) {
      if (stream || phase === 'requesting') stop();
      else void start();
    }
    if (event.target.closest('[data-monitor-sound]')) {
      if (phase === 'ready') void play(generation);
      else if (phase === 'playing') {
        output.muted = !output.muted;
        update();
      }
    }
  });
  root.addEventListener('change', event => {
    if (event.target.matches('[data-monitor-device]')) selected = event.target.value;
    if(event.target.matches('[data-noise-preset]')&&!stream&&Object.hasOwn(presets,event.target.value)){mode=event.target.value;update();}
    if(event.target.matches('[data-processing-mode]')&&!stream&&['live','hourly'].includes(event.target.value)){processing=event.target.value;update();}
  });
  media?.addEventListener('devicechange', () => {
    if (panel()) void refreshDevices();
  });
  window.addEventListener('pagehide', stop);

  return {
    show() {
      update();
      void refreshDevices();
    },
    stop,
    hasRecentClipping:()=>Boolean(lastClip&&Date.now()-lastClip<15000),
  };
}
