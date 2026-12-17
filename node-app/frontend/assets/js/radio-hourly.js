// Browser-only hourly audio capture. Each clip is an independently playable recording.
export const HOUR=3600000;
export const nextHour=now=>Math.floor(now/HOUR)*HOUR+HOUR;
export const clipExtension=type=>type.includes('ogg')?'ogg':type.includes('mp4')?'m4a':'webm';
export function createHourlyRecorder({onBatch,onClip,onState=()=>{},onError,now=Date.now,Recorder=globalThis.MediaRecorder,clipMs=30000}){
  let session=null;
  function state(s){onState({active:!s.stopping,deadline:s.deadline,clips:s.clips.length,bytes:s.bytes});}
  function deliver(s,partial){
    if(!s.clips.length)return;
    const clips=s.clips; s.clips=[];s.bytes=0;
    onBatch({clips,deadline:s.deadline,partial,meta:s.meta});
  }
  function startClip(s){
    if(s.stopping)return;
    const startedAt=now(),chunks=[];
    // Separate recording for each clip avoids invalid standalone timeslice blobs.
    let rec;
    try{
      const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>Recorder.isTypeSupported?.(t));
      rec=new Recorder(s.stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:32000});
      s.rec=rec;
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      rec.onerror=e=>{onError(e.error?.message||'Perekaman gagal.');stop();};
      rec.onstop=()=>{
        clearTimeout(s.timer);
        if(s.rec!==rec)return;
        s.rec=null;
        const type=rec.mimeType||chunks[0]?.type||'audio/webm';
        const blob=new Blob(chunks,{type});
        if(blob.size){
          const clip={blob,startedAt,endedAt:now(),extension:clipExtension(type)};
          if(onClip)onClip(clip);
          else {
            s.clips.push(clip);
            s.bytes+=blob.size;
          }
        }
        if(s.stopping){deliver(s,true);state(s);return;}
        if(now()>=s.deadline){deliver(s,false);s.deadline=nextHour(now());}
        // Limit the amount of unprocessed audio retained for each window.
        if(s.bytes>32*1024*1024){s.stopping=true;deliver(s,true);state(s);onError('Batas buffer 32 MB tercapai. Rekaman dihentikan; hasil parsial dipertahankan.');return;}
        state(s);startClip(s);
      };
      rec.start();
      s.timer=setTimeout(()=>{if(rec.state==='recording')rec.stop();},Math.max(250,Math.min(clipMs,s.deadline-now())));
    }catch(e){s.stopping=true;deliver(s,true);state(s);onError(e.message||'Perekaman tidak didukung.');}
  }
  function stop(){
    const s=session;if(!s||s.stopping)return;
    s.stopping=true;clearTimeout(s.timer);
    if(s.rec?.state==='recording')s.rec.stop();
    else if(!s.rec){deliver(s,true);state(s);}
  }
  function start(track,meta){
    if(!Recorder)throw Error('MediaRecorder tidak tersedia. Gunakan Chrome desktop terbaru.');
    if(session?.rec)throw Error('Rekaman sebelumnya sedang diselesaikan. Coba lagi.');
    if(!track||track.readyState!=='live')throw Error('Input audio belum aktif.');
    session={stream:new MediaStream([track]),meta,deadline:nextHour(now()),clips:[],bytes:0,stopping:false};
    state(session);startClip(session);
  }
  return {start,stop,cut(){
    if(session?.rec?.state==='recording')session.rec.stop();
  }};
}
