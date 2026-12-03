import {KokoroTTS, env, modelEnvironment} from './kokoro.js';
const root=new URL('./',import.meta.url).href;
env.wasmPaths=root;
modelEnvironment.allowLocalModels=true;
modelEnvironment.allowRemoteModels=false;
// The installed package already contains the model files.
modelEnvironment.useBrowserCache=false;
modelEnvironment.localModelPath=root;
// Leave processing capacity for the reader and other applications.
const parallel=self.crossOriginIsolated && navigator.hardwareConcurrency>=4 &&
  (navigator.deviceMemory||4)>=4 && !new URL(import.meta.url).searchParams.has('single');
modelEnvironment.backends.onnx.wasm.numThreads=parallel?2:1;
let model;
self.onmessage=async ({data})=>{
  try {
    model ||= KokoroTTS.from_pretrained('model',{device:'wasm',dtype:'q8'});
    const tts=await model;
    const audio=await tts.generate(data.text,{voice:data.voice,speed:1});
    self.postMessage({samples:audio.audio,hz:audio.sampling_rate},[audio.audio.buffer]);
  } catch(e){model=null;self.postMessage({error:String(e.message||e),retrySingle:parallel});}
};