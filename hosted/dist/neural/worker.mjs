import { KokoroTTS, env, modelEnvironment } from './kokoro.mjs';

const root = new URL('./', import.meta.url).href;
env.wasmPaths = root;
modelEnvironment.allowLocalModels = true;
modelEnvironment.allowRemoteModels = false;
modelEnvironment.localModelPath = root;
modelEnvironment.backends.onnx.wasm.numThreads = 1;

// The host serves individual assets below its per-file limit. Stream the
// contiguous shards as one ONNX response for the inference runtime.
const networkFetch = self.fetch.bind(self);
const modelUrl = root + 'model/onnx/model_quantized.onnx';
self.fetch = async (input, options) => {
  if ((input.url || String(input)) !== modelUrl) return networkFetch(input, options);
  let part = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      const name = String(part).padStart(2, '0');
      const response = await networkFetch(root + 'model/onnx/part-' + name);
      if (!response.ok) throw Error('Voice pack download failed');
      controller.enqueue(new Uint8Array(await response.arrayBuffer()));
      part++;
      if (part === 12) controller.close();
    }
  });
  return new Response(stream, {headers:{'Content-Type':'application/octet-stream','Content-Length':'92361116'}});
};

let engine, active;
let queue = Promise.resolve();
onmessage = ({data}) => {
  active = data.id;
  queue = queue.then(async () => {
    if (active !== data.id) return;
    try {
      if (!engine) {
        engine = KokoroTTS.from_pretrained('model', {
          dtype:'q8', device:'wasm',
          progress_callback(event) {
            if (event.status === 'progress' && event.file.endsWith('.onnx')) {
              postMessage({id:active,status:'Loading voice pack · ' + Math.floor(event.progress) + '%'});
            }
          }
        });
      }
      const tts = await engine;
      if (active !== data.id) return;
      postMessage({id:data.id,status:'Preparing narration…'});
      const out = await tts.generate(data.text,{voice:data.variant,speed:data.rate});
      if (active === data.id) postMessage({id:data.id,pcm:out.audio,sampleRate:out.sampling_rate},[out.audio.buffer]);
    } catch (err) {
      engine = null;
      postMessage({id:data.id,error:true});
    }
  });
};
