const deviceRequests=new Map();
const prefix='android:';
function ensureDeviceOption(select,value){
  if(value?.startsWith(prefix)&&!Array.from(select.options).some(o=>o.value===value))
    select.add(new Option(names[value]||('Unavailable · '+value.slice(prefix.length)),value));
}
function postDevice(op,details={}){
  const id=crypto.randomUUID();
  const message={op,id,...details};
  const promise=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      deviceRequests.delete(id);window.StorySpeech.postMessage(JSON.stringify({op:'cancel',id}));reject(Error('The installed voice timed out.'));
    },120000);
    deviceRequests.set(id,{resolve,reject,timer});
    window.StorySpeech.postMessage(JSON.stringify(message));
  });
  return {promise,id};
}
function allowDeviceVoice(voice){
  if(!voice.startsWith(prefix)||$('privateVoices').checked||localRead('allowed-'+voice,false))return true;
  if(!confirm('Allow '+(names[voice]||voice)+' to receive the text it reads? Its provider controls how that text is processed. Choose Cancel to keep the text here.'))return false;
  localWrite('allowed-'+voice,true);return true;
}
function effectiveVoice(voice){return $('privateVoices').checked && voice.startsWith(prefix)?'af_heart':voice;}
function initDeviceSpeech(){
  const control=$('privateVoices');
  control.checked=localRead('privateVoices',false);
  function explain(){$('privacyStatus').textContent=control.checked?'Device voice assignments use Heart while private listening is on.':'Device engines receive the passages they read.';}
  control.onchange=()=>{stop();localWrite('privateVoices',control.checked);explain();showResume();void checkReady();};
  explain();
  if(location.hostname!=='appassets.androidplatform.net')return;
  $('deviceVoices').hidden=false;
  if(!window.StorySpeech){$('engineStatus').textContent='Update Android System WebView to connect installed voices.';return;}
  connectDeviceSpeech();
}
function connectDeviceSpeech(){
  StorySpeech.onmessage=event=>{
    const data=JSON.parse(event.data),request=deviceRequests.get(data.id);if(!request)return;
    deviceRequests.delete(data.id);clearTimeout(request.timer);
    if(data.error)request.reject(Error(data.error));else request.resolve(data);
  };
  async function refresh(){
    try{
      const {engines}=await postDevice('list').promise;
      for(const id of Object.keys(names))if(id.startsWith(prefix))delete names[id];
      for(const [pkg,label] of Object.entries(engines))names[prefix+pkg]='Device · '+label;
      for(const select of [$('voice'),...$('cast').querySelectorAll('select')]){
        const value=select=== $('voice')?(book?.narrator||select.value):select.dataset.voice;
        for(const option of Array.from(select.options))if(option.value.startsWith(prefix))option.remove();
        for(const pkg of Object.keys(engines))ensureDeviceOption(select,prefix+pkg);
        ensureDeviceOption(select,value);if(value)select.value=value;
      }
      $('engineStatus').textContent=Object.keys(engines).length+' installed engines available.';
    }catch(e){$('engineStatus').textContent=e.message;}
  }
  window.addEventListener('storyradio-resume',refresh);
  refresh();document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  window.addEventListener('focus',refresh);
}
// Return the same message interface for bundled and device voices so character
// changes, chapter preparation, previews and the timeline share one audio path.
let preferSingleThread=false;
function openSpeechEngine(){
  let bundled,requestId,closed=false;
  const task={
    postMessage({voice,text,compact,warm}){
      voice=effectiveVoice(voice);
      if(!voice.startsWith(prefix)){
        bundled ||= new Worker('voice-worker.js'+(preferSingleThread?'?single':''),{type:'module'});
        bundled.onmessage=e=>{
          if(e.data.retrySingle && !preferSingleThread && !closed){
            preferSingleThread=true;bundled.terminate();bundled=null;task.postMessage({voice,text,compact,warm});return;
          }
          task.onmessage(e);
        };
        bundled.onerror=e=>task.onerror(e);
        bundled.postMessage({voice,text,compact,warm});return;
      }
      (async()=>{
        if(!window.StorySpeech)throw Error('This voice requires the Android app.');
        if(!allowDeviceVoice(voice))throw Error('Device voice permission declined.');
        const request=postDevice('render',{engine:voice.slice(prefix.length),text});requestId=request.id;
        const {wav}=await request.promise;
        const bytes=Uint8Array.from(atob(wav),c=>c.charCodeAt(0));
        const context=new OfflineAudioContext(1,1,24000);
        const buffer=await context.decodeAudioData(bytes.buffer);
        if(!closed)task.onmessage({data:{samples:buffer.getChannelData(0),hz:buffer.sampleRate}});
      })().catch(e=>{if(!closed)task.onmessage({data:{error:e.message}});});
    },
    terminate(){
      closed=true;bundled?.terminate();
      const request=deviceRequests.get(requestId);
      if(request){
        StorySpeech.postMessage(JSON.stringify({op:'cancel',id:requestId}));deviceRequests.delete(requestId);
        clearTimeout(request.timer);request.reject(Error('Cancelled.'));
      }
    }
  };
  return task;
}

// Serialize chapter and preview requests. Android engines may cancel an earlier
// request when a second one arrives. Reuse the loaded model across requests.
let engine=null, running=null, idleTimer;
const speechQueue=[];
function drainSpeech(){
  clearTimeout(idleTimer);
  if(running)return;
  const job=speechQueue.shift();
  if(!job){
    idleTimer=setTimeout(()=>{engine?.terminate();engine=null;},45000);
    return;
  }
  running=job;
  function finish(kind,event){
    if(running!==job)return;
    running=null;
    if(kind==='onerror'){engine?.terminate();engine=null;}
    try{job.client[kind]?.(event);}finally{drainSpeech();}
  }
  try{
    engine ||= openSpeechEngine();
    engine.onmessage=e=>finish('onmessage',e);
    engine.onerror=e=>finish('onerror',e);
    engine.postMessage(job.message);
  }catch(e){finish('onerror',e);}
}
function createSpeechWorker(preview=false){
  const client={
    postMessage(message){
      const job={client,message:{...message,compact:!preview}};
      if(preview)speechQueue.unshift(job);else speechQueue.push(job);
      drainSpeech();
    },
    terminate(){
      for(let i=speechQueue.length-1;i>=0;i--)if(speechQueue[i].client===client)speechQueue.splice(i,1);
      if(running?.client===client){running=null;engine?.terminate();engine=null;}
      drainSpeech();
    }
  };
  return client;
}

function warmNarrator(){
  if(generating || running || engine || !chapter?.text.trim() || document.hidden)return;
  const voice=effectiveVoice($('voice').value);
  if(voice.startsWith(prefix))return;
  const client=createSpeechWorker();
  client.postMessage({voice,warm:true});
}
