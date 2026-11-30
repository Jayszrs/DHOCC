// Browser-native audio conditioning. No additional package or executable.
export const presets=Object.freeze({
  mic:{noise:true,low:200,high:3900,ratio:2},
  strong:{noise:true,low:300,high:3400,ratio:3},
  line:{noise:false,low:180,high:4200,ratio:1.8},
  raw:{noise:false},
});
export function captureOptions(mode,deviceId){
  return {echoCancellation:false,noiseSuppression:presets[mode]?.noise===true,autoGainControl:false,...(deviceId?{deviceId:{exact:deviceId}}:{})};
}
export function measure(samples){
  let sum=0,clips=0;
  for(const x of samples){sum+=x*x;if(Math.abs(x)>=0.98)clips++;}
  const n=Math.max(1,samples.length);
  return {db:20*Math.log10(Math.max(0.00001,Math.sqrt(sum/n))),clipped:clips/n>=0.01};
}
export function buildGraph(ctx,stream,mode,onMeter){
  const source=ctx.createMediaStreamSource(stream),meter=ctx.createAnalyser();
  meter.fftSize=2048;source.connect(meter);
  const nodes=[source,meter];
  let output=stream;
  if(mode!=='raw'){
    const p=presets[mode]||presets.mic;
    const hp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=p.low;hp.Q.value=0.707;
    const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=Math.min(p.high,ctx.sampleRate/2-100);lp.Q.value=0.707;
    const comp=ctx.createDynamicsCompressor();comp.threshold.value=-18;comp.knee.value=16;comp.ratio.value=p.ratio;comp.attack.value=0.008;comp.release.value=0.16;
    const dest=ctx.createMediaStreamDestination();
    meter.connect(hp);hp.connect(lp);lp.connect(comp);comp.connect(dest);
    nodes.push(hp,lp,comp,dest);output=dest.stream;
  }
  const samples=new Float32Array(meter.fftSize);
  const timer=setInterval(()=>{meter.getFloatTimeDomainData(samples);onMeter(measure(samples));},120);
  return {stream:output,close(){clearInterval(timer);for(const node of nodes)node.disconnect();if(output!==stream)output.getTracks().forEach(t=>t.stop());}};
}
