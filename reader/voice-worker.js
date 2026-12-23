import {KokoroTTS, env, modelEnvironment} from './kokoro.js';
const root=new URL('./',import.meta.url).href;
env.wasmPaths=root;
modelEnvironment.allowLocalModels=true;
modelEnvironment.allowRemoteModels=false;
// The installed package already contains the model files.
modelEnvironment.useBrowserCache=false;
modelEnvironment.localModelPath=root;
// Leave processing capacity for the reader and other applications.
const options=new URL(import.meta.url).searchParams;
const parallel=self.crossOriginIsolated && navigator.hardwareConcurrency>=4 &&
  (navigator.deviceMemory||4)>=4 && !options.has('single');
// "pair": one of two engines preparing a chapter together (experimental); capped at 2 threads each.
modelEnvironment.backends.onnx.wasm.numThreads=parallel?(navigator.hardwareConcurrency>=8 && navigator.deviceMemory>=8 && !options.has('pair')?4:2):1;
let model;
self.onmessage=async ({data})=>{
  try {
    model ||= KokoroTTS.from_pretrained('model',{device:'wasm',dtype:'q8'});
    const tts=await model;
    if(data.warm){self.postMessage({ready:true});return;}
    const audio=await tts.generate(data.text,{voice:data.voice,speed:1});
    if(data.compact){
      const samples=audio.audio;
      let start=0,end=samples.length;
      const quiet=value=>Math.abs(Math.round(32767*value))<16;
      while(start<end && quiet(samples[start]))start++;
      while(end>start && quiet(samples[end-1]))end--;
      start=Math.max(0,start-300);end=Math.min(samples.length,end+300);
      const pcm=new Int16Array(end-start);
      for(let i=start;i<end;i++)pcm[i-start]=Math.round(32767*Math.max(-1,Math.min(1,samples[i])));
      self.postMessage({pcm,hz:audio.sampling_rate},[pcm.buffer]);
    }else self.postMessage({samples:audio.audio,hz:audio.sampling_rate},[audio.audio.buffer]);
  } catch(e){model=null;self.postMessage({error:String(e.message||e),retrySingle:parallel});}
};