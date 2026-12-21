const prefDefaults={roomy:true,typeSize:'',contrast:false,spaced:false,announce:true,sentences:true,restore:true,notice:true,readAlong:false,follow:false};
let prefs, previewWorker, previewAudio, previewUrl, undoPoint;
function announcePlayback(message){
  const out=$('spokenStatus');
  if(prefs?.announce && out.textContent!==message)out.textContent=message;
}
function syncReadAlong(){
  const panel=$('readingText');
  if(!prefs.follow || !prefs.readAlong || $('listen').hidden)return;
  // While a chapter is still preparing, its full duration is unknown: follow the text position instead.
  const ratio=typeof narrationRatio==='function'?narrationRatio():null;
  if(ratio!==null)panel.scrollTop=(panel.scrollHeight-panel.clientHeight)*ratio;
  else if(audio.duration>0)panel.scrollTop=(panel.scrollHeight-panel.clientHeight)*audio.currentTime/audio.duration;
}
function applyPrefs(){
  for(const key of ['roomy','contrast','spaced'])document.body.classList.toggle(key,prefs[key]);
  for(const size of ['large','extra'])document.body.classList.toggle(size+'-type',prefs.typeSize===size);
  $('spokenStatus').setAttribute('aria-live',prefs.announce?'polite':'off');
  if(!prefs.announce)$('spokenStatus').textContent='';
  $('readingPane').hidden=!prefs.readAlong;
  $('readAlong').setAttribute('aria-pressed',String(prefs.readAlong));
  $('readAlong').textContent=prefs.readAlong?'Hide chapter text':'Show chapter text';
  $('readingText').textContent=prefs.readAlong?(chapter?.text||''):'';
  $('sentencePanel').hidden=!prefs.sentences || !book?.cast?.length;
  if($('sentencePanel').hidden){$('sentencePanel').open=false;stopPreview();}
  if(!prefs.restore)clearUndo();
  if(!prefs.notice)$('news').open=false;
  syncReadAlong();
}
function setPref(key,value){
  prefs[key]=value;localWrite('preferences',prefs);applyPrefs();
}
function clearUndo(){
  undoPoint=null;$('undo').hidden=true;
}
function resetPosition(){
  if(!chapter)return;
  const time=narrationTime()??(url && audio.readyState>=1?audio.currentTime:savedSeconds(chapter.id));
  if(time>0 && prefs.restore){
    undoPoint={chapter:chapter.id,time};$('undo').hidden=false;
    $('undo').textContent='Restore position at '+clock(time);
  }
  movePosition(0);
}
function movePosition(time){
  const progressive=narrationSeek(time);
  if(!progressive && url && Number.isFinite(audio.duration))audio.currentTime=Math.min(time,audio.duration);
  localWrite('time-'+chapter.id,time);cover();
  if(!url&&!progressive)showResume();
  else $('place').textContent=time?'Saved position · '+clock(time):'Beginning of chapter';
}
function refreshSentences(){
  stopPreview();$('sentenceStatus').textContent='';
  if(!$('sentencePanel').open || !prefs.sentences || !chapter)return;
  const text=chapter.text;
  const parts=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}).segment(text):Array.from(text.matchAll(/[^.!?\n]+[.!?]*|[.!?]+/gu),m=>({segment:m[0],index:m.index}));
  const options=document.createDocumentFragment();
  for(const part of parts){
    const line=part.segment.trim();if(!line)continue;
    const start=part.index+part.segment.indexOf(line);
    const option=new Option(line,start);option.dataset.end=start+line.length;options.append(option);
  }
  $('line').replaceChildren(options);
  $('speaker').replaceChildren(...(book.cast||[]).map(p=>new Option(p.name,p.name)));
}
function stopPreview(){
  if(previewWorker){previewWorker.terminate();previewWorker=null;}
  if(previewAudio){previewAudio.onended=null;previewAudio.pause();previewAudio=null;}
  if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}
  $('sample').textContent='Preview voice';$('previewNarrator').textContent='Preview narrator';
  if(activePreviewButton?.dataset.srVoicePreview)activePreviewButton.textContent='Preview voice';
  activePreviewButton=null;
}
let activePreviewButton=null;
function sampleVoice(narrator=false,audition=null){
  if(audition&&!Object.hasOwn(names,audition.voice))return;
  const button=audition?.button||$(narrator?'previewNarrator':'sample'),status=audition?.status||$(narrator?'narratorStatus':'sentenceStatus');
  if(button===activePreviewButton && previewAudio?.paused){
    previewAudio.play().catch(()=>{status.textContent='Playback failed. Check your audio output and try again.';});return;
  }
  if(previewWorker||previewAudio){
    const same=button===activePreviewButton;
    stopPreview();if(same){status.textContent='Preview stopped.';return;}
  }
  const person=audition?{name:names[audition.voice],voice:audition.voice}:narrator?{name:'narrator',voice:$('voice').value}:book.cast?.find(p=>p.name===$('speaker').value);
  const text=audition?'Welcome to Story Radio. Every story begins with a voice.':narrator?'Welcome to Story Radio. This is your narrator.':$('line').selectedOptions[0]?.textContent.slice(0,160);
  if(!person||!text){status.textContent='Add chapter text and a character first.';return;}
  if(audio.muted||audio.volume===0){status.textContent='Volume is at zero. Raise Volume in Listen and try again.';return;}
  if(!pauseNarration()&&!generating)audio.pause();
  activePreviewButton=button;
  const task=createSpeechWorker(true);previewWorker=task;
  button.textContent='Stop preview';status.textContent='Preparing voice preview…';
  function failed(){if(previewWorker!==task && !previewAudio)return;stopPreview();status.textContent='Preview unavailable. Try again.';}
  task.onerror=failed;
  task.onmessage=async e=>{
    if(task!==previewWorker)return;
    if(e.data.error){failed();return;}
    const pcm=Int16Array.from(e.data.samples,x=>Math.round(32767*Math.max(-1,Math.min(1,x))));
    task.terminate();previewWorker=null;
    previewUrl=URL.createObjectURL(wave([new Blob([pcm])],e.data.hz));
    const clip=new Audio(previewUrl);clip.volume=audio.muted?0:audio.volume;previewAudio=clip;
    clip.onplaying=()=>{button.textContent='Stop preview';status.textContent='Previewing '+person.name+'.';};
    clip.onended=()=>{stopPreview();status.textContent='Preview finished.';};
    try{await clip.play();}
    catch{if(previewAudio===clip){button.textContent='Play prepared preview';status.textContent='Preview ready. Press Play prepared preview.';}}
  };
  task.postMessage({voice:person.voice,text});
}
function initAccessibility(){
  prefs={...prefDefaults,...localRead('preferences',{})};
  for(const key of Object.keys(prefDefaults)){
    if(key==='readAlong')continue;
    const input=$(key);
    if(key==='typeSize')input.value=prefs[key];else input.checked=prefs[key];
    input.onchange=()=>setPref(key,key==='typeSize'?input.value:input.checked);
  }
  $('readAlong').onclick=()=>setPref('readAlong',!prefs.readAlong);
  $('restart').onclick=resetPosition;
  $('undo').onclick=()=>{if(undoPoint?.chapter===chapter.id)movePosition(undoPoint.time);clearUndo();$('restart').focus();};
  $('sentencePanel').ontoggle=refreshSentences;
  $('line').onchange=$('speaker').onchange=()=>{stopPreview();$('sentenceStatus').textContent='';};
  $('sample').onclick=()=>sampleVoice();$('previewNarrator').onclick=()=>sampleVoice(true);
  $('applyLine').onclick=()=>{
    const option=$('line').selectedOptions[0];
    if(!option||!$('speaker').value)return;
    assignVoice(Number(option.value),Number(option.dataset.end),$('speaker').value);
    $('sentenceStatus').textContent='Assigned to '+$('speaker').value+'.';
  };
  audio.addEventListener('timeupdate',syncReadAlong);
  $('dismissNews').onclick=()=>{$('news').open=false;$('news').querySelector('summary').focus();};
  applyPrefs();
  fetch('release.json').then(r=>r.json()).then(info=>{
    $('newsVersion').textContent='in '+info.version;
    $('changes').replaceChildren(...info.changes.map(note=>{const li=document.createElement('li');li.textContent=note;return li;}));
    $('news').hidden=false;
    if(localRead('seenRelease','')!==info.version){
      $('news').open=prefs.notice;localWrite('seenRelease',info.version);
    }
  }).catch(()=>{});
}
