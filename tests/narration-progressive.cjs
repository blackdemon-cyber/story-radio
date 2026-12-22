const assert=require('node:assert/strict');

// Progressive narration (experimental, off by default) with a deterministic stub speech engine.
// The stub renders a tone whose length follows the text, and each request waits until the test
// releases it, so buffering, seeking and handover happen at chosen moments.
const url='http://127.0.0.1:8000';
const PARAGRAPHS=['The rain came early to the harbour town that year.','Mara counted the boats from the lighthouse window.',
  'Seven had left at dawn and only five had come back.','She wrote their names in the log and waited for the others.',
  'By evening the fog had swallowed the breakwater whole.','A bell rang somewhere beyond it, slow and patient.'];
const TEXT=PARAGRAPHS.join('\n\n');

function installStub(){
  try{localStorage.setItem('radio:writing-tutorial-v1','seen');}catch{}
  const tts=window.__tts={queue:[],requests:0,terminated:0,samplesPerChar:240,auto:false,events:[],timeline:[],plays:0};
  function deliver(job){
    if(job.client.dead)return;
    const n=job.message.text.length*tts.samplesPerChar,pcm=new Int16Array(n);
    let seed=0;for(const c of job.message.text)seed=(seed*31+c.charCodeAt(0))%997;
    const step=2*Math.PI*(200+seed)/24000;
    for(let i=0;i<n;i++)pcm[i]=Math.round(8000*Math.sin(i*step));
    job.client.onmessage?.({data:{hz:24000,pcm}});
  }
  window.__release=(count=1)=>{let done=0;while(done<count&&tts.queue.length){deliver(tts.queue.shift());done++;}return done;};
  function stub(preview=false){
    const client={
      postMessage(message){
        if(message.warm)return;
        // Voice previews stay pending: they keep a preview active while the chapter is prepared.
        if(preview){tts.previews=(tts.previews||0)+1;return;}
        tts.requests++;const job={client,message};
        if(tts.auto)setTimeout(()=>deliver(job),0);else tts.queue.push(job);
      },
      terminate(){client.dead=true;tts.terminated++;tts.queue=tts.queue.filter(j=>j.client!==client);}
    };
    return client;
  }
  document.addEventListener('DOMContentLoaded',()=>{
    window.createSpeechWorker=stub;
    // Test policy: 'always' starts as soon as anything is prepared; otherwise the real adaptive policy runs.
    const real=StoryNarration.adaptiveDecision;
    StoryNarration.adaptiveDecision=s=>window.__policy==='always'&&s.bufferedSeconds>0?{play:true,reason:'test'}:
      window.__policy==='never'&&!s.complete?{play:false,reason:'next-group'}:real(s);
    document.addEventListener('sr-narration-state',e=>tts.events.push(e.detail.state));
    const audio=document.getElementById('audio');
    // __holdMetadata delays "loadedmetadata" of the full recording, to act during the final handover.
    const add=audio.addEventListener.bind(audio),remove=audio.removeEventListener.bind(audio),wrapped=new Map();tts.held=[];
    audio.addEventListener=(type,fn,opts)=>{
      if(type!=='loadedmetadata'||typeof fn!=='function')return add(type,fn,opts);
      const w=e=>{if(window.__holdMetadata&&url&&audio.getAttribute('src')===url)tts.held.push(()=>fn(e));else fn(e);};
      wrapped.set(fn,w);return add(type,w,opts);
    };
    audio.removeEventListener=(type,fn,opts)=>{const w=wrapped.get(fn);if(w){wrapped.delete(fn);return remove(type,w,opts);}return remove(type,fn,opts);};
    let handler=null,handlerWrap=null;
    Object.defineProperty(audio,'onloadedmetadata',{configurable:true,get:()=>handler,set:fn=>{
      if(handlerWrap)remove('loadedmetadata',handlerWrap);
      handler=typeof fn==='function'?fn:null;
      handlerWrap=handler&&(e=>{if(window.__holdMetadata&&url&&audio.getAttribute('src')===url)tts.held.push(()=>handler?.(e));else handler(e);});
      if(handlerWrap)add('loadedmetadata',handlerWrap);
    }});
    tts.metadataListeners=()=>wrapped.size;
    window.__releaseMetadata=()=>{window.__holdMetadata=false;for(const f of tts.held.splice(0))f();};
    audio.addEventListener('play',()=>tts.plays++);
    audio.addEventListener('timeupdate',()=>{
      const t=typeof narrationTime==='function'?narrationTime():null;
      tts.timeline.push(t??audio.currentTime);
    });
  });
}

async function open(browser,{progressive=true,policy='always',speed}={}){
  const context=await browser.newContext();
  await context.addInitScript(installStub);
  await context.addInitScript(([on,policy])=>{
    window.__policy=policy;
    try{if(on)localStorage.setItem('radio:progressive-narration','true');}catch{}
  },[progressive,policy]);
  const page=await context.newPage();
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(url);
  await page.waitForFunction(()=>window.srLibraryReady);
  await page.evaluate(async([text,speed])=>{
    view(true);$('text').value=text;$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
    view(false);
    if(speed){$('speed').value=speed;$('speed').onchange();}
    localStorage.removeItem('radio:time-'+chapter.id);
  },[TEXT,speed]);
  return {context,page};
}
// On timeout, report the player state so a CI failure shows where playback stopped.
const until=async(page,fn,arg,timeout=20000)=>{
  try{return await page.waitForFunction(fn,arg,{timeout,polling:20});}
  catch(e){
    const state=await page.evaluate(()=>{const p=activeProgressive;return {status:$('status').textContent,button:$('play').textContent,
      paused:audio.paused,readyState:audio.readyState,error:audio.error?.code??null,src:(audio.getAttribute('src')||'').slice(0,20),generating,
      progressive:p&&{started:p.started,want:p.want,buffering:p.buffering,loading:p.loading,failed:p.failed,complete:p.complete,handedOff:p.handedOff,
        pending:p.pending,lastTime:p.lastTime,seg:p.seg,prepared:p.preparedSeconds()},events:__tts.events.slice(-8)};}).catch(x=>'unavailable: '+x.message);
    throw new Error(e.message+'\nPlayer state: '+JSON.stringify(state));
  }
};
const start=page=>page.evaluate(()=>{window.__read=read();window.__read.catch(e=>console.error(e));return spokenGroups().length;});
// Waits for each request: read() hashes and checks caches before it asks for the first group.
const release=(page,n)=>page.evaluate(async n=>{
  const deadline=performance.now()+20000;
  for(let done=0;done<n;){
    if(__release(1))done++;
    else if(performance.now()>deadline)throw Error('only '+done+' of '+n+' speech requests arrived');
    else await new Promise(r=>setTimeout(r,5));
  }
},n);
const releaseAll=page=>page.evaluate(async()=>{for(;;){if(!__release(1)&&!generating)return;await new Promise(r=>setTimeout(r,5));}});
const handedOver=page=>until(page,()=>!generating&&url&&!activeProgressive&&audio.readyState>=1);
const fullBytes=page=>page.evaluate(async()=>{
  const bytes=await (await fetch(url)).arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);
  const recent=await result(db.transaction('recordings').objectStore('recordings').get('recent'));
  const stored=recent?await crypto.subtle.digest('SHA-256',await recent.audio.arrayBuffer()):null;
  const hex=b=>b?[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join(''):null;
  return {size:bytes.byteLength,hash:hex(hash),recent:hex(stored)};
});
function assertContinuous(timeline,label){
  for(let i=1;i<timeline.length;i++){
    const step=timeline[i]-timeline[i-1];
    assert.ok(step>-0.05,label+': position went back from '+timeline[i-1]+' to '+timeline[i]);
    assert.ok(step<1.2,label+': position jumped from '+timeline[i-1]+' to '+timeline[i]);
  }
}

const completeWhilePlaying=async page=>{
  await start(page);await release(page,2);
  await until(page,()=>activeProgressive?.started&&!audio.paused&&!activeProgressive.loading);
  await page.evaluate(async()=>{for(;;){__release(1);if(activeProgressive?.complete)return;await new Promise(r=>setTimeout(r,5));}});
  // Precondition: generation is complete while a segment is still playing (the handover has not begun).
  assert.equal(await page.evaluate(()=>!activeProgressive.handedOff&&!audio.paused&&String(activeProgressive.segUrl).startsWith('blob:')),true,'segment still playing at completion');
};
const addSecondChapter=(page,text='Short second chapter.')=>page.evaluate(async text=>{
  const first=chapter.id;$('add').click();
  $('text').value=text;$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
  await new Promise(r=>setTimeout(r,300));await selectChapter(first);view(false);localStorage.removeItem('radio:time-'+chapter.id);
  const real=selectChapter;window.__selects=0;window.selectChapter=async id=>{__selects++;return real(id);};
},text);
// Several seconds of stub audio, so a test can observe the next chapter playing before it ends.
const SECOND=PARAGRAPHS.slice(0,3).join('\n\n');

module.exports=async browser=>{
  // Setting off (the default): the unchanged full-chapter path. Its WAV is the reference recording.
  let reference;
  {
    const {context,page}=await open(browser,{progressive:false});
    try{
      assert.equal(await page.evaluate(()=>$('sr-progressive').checked),false,'experimental setting is off by default');
      const groups=await start(page);assert.ok(groups>=6,'fixture has several spoken groups');
      await release(page,2);
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(()=>[activeProgressive,url,audio.paused]).then(([p,u,paused])=>p===null&&u===null&&paused),true,'nothing plays before the chapter is ready');
      await releaseAll(page);await handedOver(page);
      reference=await fullBytes(page);
      assert.equal(reference.hash,reference.recent,'full recording is cached as before');
    }finally{await context.close();}
  }

  // Progressive start, handover to a byte-identical recording, continuous position, no duplicate play.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused&&generating);
      assert.equal(await page.evaluate(()=>$('play').textContent),'Pause');
      await releaseAll(page);await handedOver(page);
      const bytes=await fullBytes(page);
      assert.deepEqual(bytes,reference,'final recording and cache identical to the full-chapter path');
      await until(page,()=>!audio.paused&&audio.currentTime>0.3);
      const {timeline,events,peak}=await page.evaluate(()=>({timeline:__tts.timeline,events:__tts.events}));
      assertContinuous(timeline,'handover');
      assert.ok(events.includes('playing'));
      assert.equal(await page.evaluate(()=>readyKey===chapter.id+'|'+$('voice').value),true);
      // The checkbox reflects and stores the setting.
      await page.evaluate(()=>{$('sr-progressive').checked=false;$('sr-progressive').onchange();});
      assert.equal(await page.evaluate(()=>localStorage.getItem('radio:progressive-narration')),'false');
    }finally{await context.close();}
  }

  // Underrun: playback reports buffering (never "playing"), then resumes where it stopped.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,1);
      await until(page,()=>__tts.events.at(-1)==='buffering');
      const state=await page.evaluate(()=>({paused:audio.paused,status:$('status').textContent,time:narrationTime(),prepared:activeProgressive.preparedSeconds()}));
      assert.equal(state.paused,true);assert.match(state.status,/Buffering/);
      assert.ok(Math.abs(state.time-state.prepared)<0.05,'waits at the end of prepared audio');
      await release(page,1);
      await until(page,()=>!audio.paused&&narrationTime()>__tts.timeline[0]+0);
      await until(page,t=>narrationTime()>t+0.1,state.time);
      await releaseAll(page);await handedOver(page);
      assertContinuous(await page.evaluate(()=>__tts.timeline),'underrun');
    }finally{await context.close();}
  }

  // Pause while buffering: the explicit pause survives new audio and the final handover.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,1);
      await until(page,()=>__tts.events.at(-1)==='buffering');
      await page.locator('#play').click();
      const pausedAt=await page.evaluate(()=>{window.__playsAtPause=__tts.plays;return narrationTime();});
      assert.equal(await page.evaluate(()=>$('play').textContent),'Resume');
      await release(page,1);await page.waitForTimeout(200);
      assert.equal(await page.evaluate(()=>audio.paused),true,'new audio does not resume an explicit pause');
      await releaseAll(page);await handedOver(page);
      const after=await page.evaluate(()=>({paused:audio.paused,time:audio.currentTime,plays:__tts.plays-__playsAtPause,button:$('play').textContent,saved:savedSeconds(chapter.id)}));
      assert.equal(after.paused,true);assert.equal(after.plays,0);assert.equal(after.button,'Resume');
      assert.ok(Math.abs(after.time-pausedAt)<0.05,'handover keeps the paused position');
      assert.ok(Math.abs(after.saved-pausedAt)<0.05,'paused position is saved');
      await page.locator('#play').click();
      await until(page,()=>!audio.paused);
    }finally{await context.close();}
  }

  // Seeking: the latest seek wins; a seek past prepared audio waits there, then continues from it.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,3);
      await until(page,()=>activeProgressive?.started&&!audio.paused);
      await page.evaluate(()=>{narrationSeek(1.4);narrationSeek(0.2);});
      await until(page,()=>!activeProgressive.loading&&!audio.paused);
      const time=await page.evaluate(()=>narrationTime());
      assert.ok(time>=0.2&&time<0.6,'superseded seek is ignored, got '+time);
      const prepared=await page.evaluate(()=>activeProgressive.preparedSeconds());
      const target=prepared+1.5;
      // Mid-segment seek past prepared audio: the old segment stops at once and stays silent while waiting.
      const now=await page.evaluate(t=>{narrationSeek(t);window.__playsAtSeek=__tts.plays;return {paused:audio.paused,src:audio.getAttribute('src'),state:__tts.events.at(-1)};},target);
      assert.deepEqual(now,{paused:true,src:null,state:'buffering'});
      for(let k=0;k<6;k++){
        await page.waitForTimeout(50);
        assert.equal(await page.evaluate(()=>audio.paused&&__tts.plays===__playsAtSeek),true,'no audio while waiting for the seek target');
      }
      assert.ok(Math.abs(await page.evaluate(()=>narrationTime())-target)<0.01);
      // Release groups until the target is prepared: playback resumes exactly there.
      while(await page.evaluate(t=>activeProgressive.preparedSeconds()<=t,target))await release(page,1);
      await until(page,()=>!activeProgressive.buffering&&!activeProgressive.loading&&!audio.paused);
      const resumed=await page.evaluate(()=>narrationTime());
      assert.ok(resumed>=target-0.01&&resumed<target+0.3,'resumes at the seek target, got '+resumed+' for '+target);
      await releaseAll(page);await handedOver(page);
      const at=await page.evaluate(()=>audio.currentTime);
      assert.ok(at>=target-0.05&&at<target+2,'continues from the requested position, got '+at+' for '+target);
    }finally{await context.close();}
  }

  // Segment failure while paused: falls back to the full recording at the same place, still paused.
  {
    const {context,page}=await open(browser);
    try{
      await page.evaluate(()=>{const real=wave;window.wave=(parts,hz)=>window.__breakSegments?new Blob(['not audio'],{type:'audio/wav'}):real(parts,hz);});
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused);
      await page.locator('#play').click();
      await page.evaluate(()=>{window.__breakSegments=true;window.__playsAtPause=__tts.plays;narrationSeek(0.3);});
      await until(page,()=>activeProgressive.failed);
      assert.match(await page.evaluate(()=>$('status').textContent),/full chapter/);
      await page.evaluate(()=>{window.__breakSegments=false;});
      await releaseAll(page);await handedOver(page);
      const after=await page.evaluate(()=>({paused:audio.paused,time:audio.currentTime,plays:__tts.plays-__playsAtPause}));
      assert.equal(after.paused,true,'fallback keeps the pause');assert.equal(after.plays,0);
      assert.ok(Math.abs(after.time-0.3)<0.05,'fallback does not restart from 0, got '+after.time);
    }finally{await context.close();}
  }

  // Stale generation: after a voice change stops narration, the old controller and its events do nothing.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused);
      const result=await page.evaluate(async()=>{
        const old=activeProgressive,oldEnded=audio.onended;
        const other=[...$('voice').options].find(o=>o.value!==$('voice').value&&!o.value.startsWith('android:'));
        $('voice').value=other.value;$('voice').onchange();
        const after={src:audio.getAttribute('src'),active:activeProgressive,generating};
        old.groupReady(2,{hz:24000,pcm:new Blob([new Int16Array(24000)])});old.seek(0.5);old.toggle();
        oldEnded?.();await new Promise(r=>setTimeout(r,200));
        return {after,src:audio.getAttribute('src'),active:activeProgressive,paused:audio.paused,events:__tts.events.at(-1),terminated:__tts.terminated,queued:__tts.queue.length};
      });
      assert.equal(result.after.src,null);assert.equal(result.after.active,null);assert.equal(result.after.generating,false);
      assert.equal(result.src,null,'stale events do not load audio');assert.equal(result.active,null);assert.equal(result.paused,true);
      assert.equal(result.events,'stopped');assert.ok(result.terminated>=1);assert.equal(result.queued,0);
    }finally{await context.close();}
  }

  // Non-1x speed is kept on every segment and after the handover.
  {
    const {context,page}=await open(browser,{speed:'1.5'});
    try{
      await start(page);await release(page,1);
      await until(page,()=>activeProgressive?.started&&!audio.paused);
      assert.equal(await page.evaluate(()=>audio.playbackRate),1.5);
      await until(page,()=>__tts.events.at(-1)==='buffering');
      await release(page,1);
      await until(page,()=>!audio.paused&&!activeProgressive.loading);
      assert.equal(await page.evaluate(()=>audio.playbackRate),1.5);
      await releaseAll(page);await handedOver(page);
      assert.equal(await page.evaluate(()=>audio.playbackRate),1.5);
      assertContinuous(await page.evaluate(()=>__tts.timeline),'speed');
    }finally{await context.close();}
  }

  // The real adaptive policy waits for a measured rate and does not start when generation is slow.
  {
    const {context,page}=await open(browser,{policy:'adaptive'});
    try{
      await start(page);
      await page.waitForTimeout(400);await release(page,1); // ~0.4 s for ~50 characters of 0.5 s audio
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(()=>activeProgressive.started),false,'slow generation does not start early');
      await releaseAll(page);await handedOver(page);
      await until(page,()=>!audio.paused);
    }finally{await context.close();}
  }

  // Device voices keep the full-chapter path.
  {
    const {context,page}=await open(browser);
    try{
      await page.evaluate(()=>{const real=spokenGroups;window.spokenGroups=()=>real().map(([l,p])=>[l,p,'android:test-voice']);});
      await start(page);await release(page,3);await page.waitForTimeout(150);
      assert.equal(await page.evaluate(()=>activeProgressive),null);
      assert.equal(await page.evaluate(()=>audio.paused&&!url),true);
      await releaseAll(page);await handedOver(page);
    }finally{await context.close();}
  }

  // Autoplay rejection: says so, does not claim to be playing, and stays paused through the handover.
  {
    const {context,page}=await open(browser);
    try{
      await page.evaluate(()=>{const real=HTMLMediaElement.prototype.play;let once=true;
        HTMLMediaElement.prototype.play=function(){if(once){once=false;return Promise.reject(new DOMException('blocked','NotAllowedError'));}return real.call(this);};});
      await start(page);await release(page,2);
      await until(page,()=>$('status').textContent==='Tap Play to start listening.');
      assert.equal(await page.evaluate(()=>$('play').textContent),'Resume');
      assert.equal(await page.evaluate(()=>__tts.events.includes('playing')),false);
      await releaseAll(page);await handedOver(page);
      assert.equal(await page.evaluate(()=>audio.paused),true);
    }finally{await context.close();}
  }

  // The end of a progressively started chapter advances to the next chapter once.
  {
    const {context,page}=await open(browser);
    try{
      await page.evaluate(async([text])=>{
        const first=chapter.id;$('add').click();
        $('text').value=text;$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
        await new Promise(r=>setTimeout(r,300));await selectChapter(first);view(false);
        const real=selectChapter;window.__selects=0;window.selectChapter=async id=>{__selects++;return real(id);};
        __tts.auto=true;
      },['Short second chapter.']);
      await start(page);
      await until(page,()=>__selects>=1,null,30000);
      await page.waitForTimeout(500);
      assert.equal(await page.evaluate(()=>__selects),1,'auto-next runs once');
    }finally{await context.close();}
  }

  // Native controls, media keys or an OS interruption pause the element directly: that is an explicit pause.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused&&!activeProgressive.loading);
      await page.evaluate(()=>audio.pause());
      await until(page,()=>activeProgressive.want===false);
      const pausedAt=await page.evaluate(()=>{window.__playsAtPause=__tts.plays;return narrationTime();});
      assert.equal(await page.evaluate(()=>$('play').textContent),'Resume');
      await release(page,1);await page.waitForTimeout(200);
      assert.equal(await page.evaluate(()=>audio.paused&&__tts.plays===__playsAtPause),true,'group-ready does not resume');
      await releaseAll(page);await handedOver(page);
      const after=await page.evaluate(()=>({paused:audio.paused,time:audio.currentTime,plays:__tts.plays-__playsAtPause}));
      assert.equal(after.paused,true);assert.equal(after.plays,0,'handover does not resume');
      assert.ok(Math.abs(after.time-pausedAt)<0.05);
    }finally{await context.close();}
  }
  {
    // Native play resumes intent; a later underrun still buffers and continues.
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused&&!activeProgressive.loading);
      await page.evaluate(()=>audio.pause());await until(page,()=>activeProgressive.want===false);
      await page.evaluate(()=>audio.play());await until(page,()=>activeProgressive.want===true&&!audio.paused);
      await until(page,()=>__tts.events.at(-1)==='buffering');
      await release(page,1);await until(page,()=>!audio.paused);
      await releaseAll(page);await handedOver(page);
    }finally{await context.close();}
  }

  // A voice preview during progressive playback pauses it through the controller, with no later resume.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused&&!activeProgressive.loading);
      await page.evaluate(()=>{window.__playsAtPause=__tts.plays;sampleVoice(true);});
      assert.equal(await page.evaluate(()=>[audio.paused,activeProgressive.want,!!previewWorker].join()),'true,false,true');
      await releaseAll(page);await handedOver(page);
      assert.equal(await page.evaluate(()=>audio.paused&&__tts.plays===__playsAtPause),true);
    }finally{await context.close();}
  }
  // A preview started while the chapter prepares keeps the existing behaviour: no early start, Play after preview.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);
      await page.evaluate(()=>sampleVoice(true));
      await release(page,3);await page.waitForTimeout(150);
      assert.equal(await page.evaluate(()=>activeProgressive.started),false);
      await releaseAll(page);await handedOver(page);
      assert.equal(await page.evaluate(()=>[audio.paused,$('status').textContent].join()),'true,Chapter ready. Tap Play after your preview.');
    }finally{await context.close();}
  }

  // A play() rejection that arrives after a newer load does not cancel playback.
  {
    const {context,page}=await open(browser);
    try{
      await page.evaluate(()=>{const real=HTMLMediaElement.prototype.play;let first=true;
        HTMLMediaElement.prototype.play=function(){
          if(first){first=false;real.call(this).catch(()=>{});return new Promise((_,no)=>setTimeout(()=>no(new DOMException('late','NotAllowedError')),400));}
          return real.call(this);
        };});
      await start(page);await release(page,3);
      await until(page,()=>activeProgressive?.started&&!activeProgressive.loading);
      await page.evaluate(()=>narrationSeek(0.1));
      await page.waitForTimeout(700);
      assert.equal(await page.evaluate(()=>activeProgressive.want&&!audio.paused),true,'stale rejection ignored');
    }finally{await context.close();}
  }

  // Stale ended and error events from a replaced segment change nothing.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,3);
      await until(page,()=>activeProgressive?.started&&!audio.paused&&!activeProgressive.loading);
      const state=await page.evaluate(async()=>{
        const ended=audio.onended,error=audio.onerror;
        narrationSeek(0.2);
        await new Promise(r=>{const w=()=>!activeProgressive.loading&&!audio.paused?r():setTimeout(w,10);w();});
        const seg=JSON.stringify(activeProgressive.seg),token=activeProgressive.loadToken;
        ended();error();await new Promise(r=>setTimeout(r,100));
        return {same:JSON.stringify(activeProgressive.seg)===seg&&activeProgressive.loadToken===token,failed:activeProgressive.failed,playing:!audio.paused};
      });
      assert.deepEqual(state,{same:true,failed:false,playing:true});
    }finally{await context.close();}
  }

  // Pause and seek while the full recording loads are applied when it is ready.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused&&!activeProgressive.loading);
      await page.evaluate(async()=>{for(;;){__release(1);if(activeProgressive?.complete)return;await new Promise(r=>setTimeout(r,5));}});
      const during=await page.evaluate(()=>{narrationSeek(1.0);const p=activeProgressive;p.toggle();narrationSeek(2.5);
        window.__playsAtPause=__tts.plays;return {handedOff:p.handedOff,button:$('play').textContent};});
      assert.deepEqual(during,{handedOff:true,button:'Resume'});
      await handedOver(page);
      const after=await page.evaluate(()=>({paused:audio.paused,time:audio.currentTime,plays:__tts.plays-__playsAtPause}));
      assert.equal(after.paused,true);assert.equal(after.plays,0);
      assert.ok(Math.abs(after.time-2.5)<0.05,'latest seek during handover wins, got '+after.time);
    }finally{await context.close();}
  }

  // A segment error after generation completed hands over at the current position (not 0) and keeps playing.
  {
    const {context,page}=await open(browser);
    try{
      await start(page);await release(page,2);
      await until(page,()=>activeProgressive?.started&&!audio.paused&&!activeProgressive.loading&&narrationTime()>0.3);
      await page.evaluate(async()=>{for(;;){__release(1);if(activeProgressive?.complete)return;await new Promise(r=>setTimeout(r,5));}});
      const at=await page.evaluate(()=>{const t=narrationTime();audio.onerror();return t;});
      await handedOver(page);await until(page,()=>!audio.paused);
      const time=await page.evaluate(()=>audio.currentTime);
      assert.ok(time>=at-0.05&&time<at+1,'fallback after completion keeps the position, got '+time+' for '+at);
    }finally{await context.close();}
  }

  // A seek to the end after completion is a requested position: it plays the last moment like the
  // full-chapter path and ends the chapter once.
  {
    const {context,page}=await open(browser);
    try{
      await completeWhilePlaying(page);
      await page.evaluate(()=>{window.__ends=0;new MutationObserver(()=>{if($('status').textContent==='Chapter finished')__ends++;}).observe($('status'),{childList:true,characterData:true,subtree:true});
        narrationSeek(activeProgressive.preparedSeconds());});
      await until(page,()=>$('status').textContent==='Chapter finished');
      await page.waitForTimeout(400);
      const after=await page.evaluate(()=>({ends:__ends,paused:audio.paused,saved:savedSeconds(chapter.id),active:activeProgressive,generating}));
      assert.deepEqual(after,{ends:1,paused:true,saved:0,active:null,generating:false});
    }finally{await context.close();}
  }

  // Handover requested at the end, then a seek back while the recording loads: the latest target wins and
  // the chapter neither resets nor advances.
  {
    const {context,page}=await open(browser);
    try{
      await addSecondChapter(page);
      await completeWhilePlaying(page);
      await page.evaluate(()=>{window.__holdMetadata=true;narrationSeek(activeProgressive.preparedSeconds());narrationSeek(1.0);});
      await until(page,()=>__tts.held.length>0);
      await page.evaluate(()=>__releaseMetadata());
      await until(page,()=>__selects>0||(!generating&&url&&!activeProgressive&&!audio.paused));
      const after=await page.evaluate(()=>({time:audio.currentTime,status:$('status').textContent,selects:__selects}));
      assert.ok(after.time>=0.95&&after.time<1.6,'continues from the seek back, got '+after.time);
      assert.notEqual(after.status,'Chapter finished');assert.equal(after.selects,0);
    }finally{await context.close();}
  }

  // A paused seek past the end during the handover stays paused at the end, with no auto-advance.
  {
    const {context,page}=await open(browser);
    try{
      await addSecondChapter(page);
      await completeWhilePlaying(page);
      await page.evaluate(()=>{window.__holdMetadata=true;narrationSeek(activeProgressive.preparedSeconds()+5);activeProgressive.toggle();window.__playsAtPause=__tts.plays;});
      await until(page,()=>__tts.held.length>0);
      await page.evaluate(()=>__releaseMetadata());
      await until(page,()=>__selects>0||(!generating&&url&&!activeProgressive&&audio.readyState>=1));await page.waitForTimeout(500);
      const after=await page.evaluate(()=>({paused:audio.paused,plays:__tts.plays-__playsAtPause,status:$('status').textContent,selects:__selects,nearEnd:audio.duration-audio.currentTime}));
      assert.equal(after.paused,true);assert.equal(after.plays,0);assert.equal(after.selects,0,'no auto-advance while paused');
      assert.equal(after.status,'Ready to play');assert.ok(after.nearEnd>0&&after.nearEnd<=0.15);
    }finally{await context.close();}
  }

  // Stop and a new generation during the final load: the stale handover releases its segment and its
  // late metadata changes nothing in the new generation.
  {
    const {context,page}=await open(browser);
    try{
      await completeWhilePlaying(page);
      await page.evaluate(()=>{window.__oldSegment=activeProgressive.segUrl;window.__holdMetadata=true;narrationSeek(1.0);});
      await until(page,()=>__tts.held.length>0);
      const result=await page.evaluate(async()=>{
        const other=[...$('voice').options].find(o=>o.value!==$('voice').value&&!o.value.startsWith('android:'));
        $('voice').value=other.value;$('voice').onchange();
        await new Promise(r=>setTimeout(r,50));
        const listeners=__tts.metadataListeners();
        const revoked=await fetch(__oldSegment).then(()=>false,()=>true);
        window.__read=read();
        await new Promise(r=>{const w=()=>activeProgressive?r():setTimeout(w,5);w();});
        const fresh=activeProgressive;
        __releaseMetadata();await new Promise(r=>setTimeout(r,200));
        return {revoked,same:activeProgressive===fresh,generating,src:audio.getAttribute('src'),status:$('status').textContent,listeners};
      });
      assert.deepEqual(result,{revoked:true,same:true,generating:true,src:null,status:result.status,listeners:0});
      assert.notEqual(result.status,'Chapter finished');assert.notEqual(result.status,'Ready to play');
      await releaseAll(page);await handedOver(page);
    }finally{await context.close();}
  }
  // Full-chapter path: stop during the recording load cancels the pending wait (no listener is left behind).
  {
    const {context,page}=await open(browser,{progressive:false});
    try{
      await page.evaluate(()=>{window.__holdMetadata=true;});
      await start(page);await releaseAll(page).catch(()=>{});
      await until(page,()=>__tts.held.length>0);
      const left=await page.evaluate(async()=>{const before=__tts.metadataListeners();stop();await new Promise(r=>setTimeout(r,20));
        const after=__tts.metadataListeners();__releaseMetadata();await new Promise(r=>setTimeout(r,100));
        return {before,after,src:audio.getAttribute('src'),status:$('status').textContent};});
      assert.deepEqual(left,{before:1,after:0,src:null,status:'Ready to listen'});
    }finally{await context.close();}
  }
  // Waiting for enough audio is the adaptive policy, not a cancel: the hint says so, nothing is cancelled
  // without a press, and the full chapter then plays by itself. A press of Cancel preparation is logged.
  {
    const {context,page}=await open(browser,{policy:'never'});
    try{
      await start(page);await release(page,2);
      await until(page,()=>/Listening starts automatically/.test($('hint').textContent));
      assert.equal(await page.evaluate(()=>$('play').textContent),'Cancel preparation');
      assert.equal(await page.evaluate(()=>generating&&!activeProgressive.started),true);
      await releaseAll(page);
      await until(page,()=>!generating&&url&&!audio.paused&&audio.currentTime>0);
      const log=await page.evaluate(()=>JSON.parse(srNarrationDiagnostics()));
      const kinds=log.events.map(e=>e.event);
      assert.equal(kinds.includes('cancel'),false,'no cancel without a press');
      assert.equal(kinds.includes('stop'),false,'no stop without a press');
      assert.ok(kinds.filter(k=>k==='decision').length>=2,'decisions are logged');
      assert.equal(log.events.find(e=>e.event==='attach').autoplay,true);
      assert.equal(JSON.stringify(log).includes('harbour'),false,'diagnostics hold no chapter text');
    }finally{await context.close();}
  }
  {
    const {context,page}=await open(browser,{policy:'never'});
    try{
      await start(page);await release(page,1);
      await until(page,()=>generating&&__tts.queue.length>0);
      await page.evaluate(()=>$('play').click());
      const after=await page.evaluate(()=>({generating,status:$('status').textContent,events:JSON.parse(srNarrationDiagnostics()).events.map(e=>e.event+(e.by?':'+e.by:'')+(e.reason?':'+e.reason:''))}));
      assert.equal(after.generating,false);assert.equal(after.status,'Ready to listen');
      assert.ok(after.events.includes('cancel:button'),after.events.join());
      assert.ok(after.events.includes('stop:cancel-button'),after.events.join());
    }finally{await context.close();}
  }
  // A device that prepares slower than it plays: the hint explains the late start.
  {
    const {context,page}=await open(browser,{policy:'real'});
    try{
      await page.evaluate(()=>{const real=performance.now.bind(performance);let skew=0;
        // Each delivered group appears to take 1 s per character to prepare.
        const deliver=window.__release;window.__release=n=>{const done=deliver(n);skew+=done*60000;return done;};
        performance.now=()=>real()+skew;});
      await start(page);await release(page,1);
      await until(page,()=>/slower than it plays/.test($('hint').textContent));
      assert.equal(await page.evaluate(()=>activeProgressive.started),false);
      await releaseAll(page);await until(page,()=>!generating&&url&&!audio.paused);
    }finally{await context.close();}
  }

  // A real natural end advances to the next chapter and the next chapter is audibly playing, with the
  // setting on and off, for a cold and a cached next chapter.
  for(const progressive of [true,false])for(const cached of [false,true]){
    const label='auto-next progressive='+progressive+' cached='+cached;
    const {context,page}=await open(browser,{progressive,policy:'always'});
    try{
      await addSecondChapter(page,SECOND);
      await page.evaluate(()=>{__tts.auto=true;});
      if(cached){
        await page.evaluate(async()=>{await selectChapter(book.chapters[1].id);view(false);window.__read=read();});
        await until(page,()=>!generating&&url&&!audio.paused);
        await page.evaluate(async()=>{stop();await selectChapter(book.chapters[0].id);view(false);localStorage.removeItem('radio:time-'+chapter.id);__selects=0;});
      }
      const firstRequests=await page.evaluate(()=>__tts.requests);
      await start(page);
      await until(page,()=>__selects>=1&&chapter.id===book.chapters[1].id&&!generating&&url&&!audio.paused&&audio.currentTime>0.2,null,30000)
        .catch(async e=>{const d=await page.evaluate(()=>({selects:__selects,ch:book.chapters.findIndex(c=>c.id===chapter.id),ev:JSON.parse(srNarrationDiagnostics()).events.map(e=>JSON.stringify(e))})).catch(()=>null);throw new Error(label+': '+e.message+'\nDIAG '+JSON.stringify(d));});
      const after=await page.evaluate(([n])=>({selects:__selects,src:audio.getAttribute('src')===url,status:$('status').textContent,requests:__tts.requests-n,
        next:JSON.parse(srNarrationDiagnostics()).events.filter(e=>e.event==='next').map(e=>e.result)}),[firstRequests]);
      assert.equal(after.selects,1,label);assert.equal(after.src,true,label);assert.equal(after.status,'Reading chapter',label);
      assert.deepEqual(after.next,['selected'],label);
      // Cached: only the first chapter is prepared again (the second comes from the saved recording or clip cache).
      if(cached)assert.ok(after.requests<=PARAGRAPHS.length,label+' prepared '+after.requests);
    }finally{await context.close();}
  }

  // The next chapter's writing is still being saved (or the save failed): it still plays next,
  // using the same text the chapter list shows.
  {
    const {context,page}=await open(browser,{policy:'always'});
    try{
      await addSecondChapter(page);
      await page.evaluate(async()=>{
        const next=book.chapters[1].id;
        const tx=db.transaction('texts','readwrite');tx.objectStore('texts').put('',next);await new Promise(r=>tx.oncomplete=r);
        writes.set(next,{content:{text:'Pending second chapter. '.repeat(8).trim(),ranges:[]}});
        __tts.auto=true;
      });
      await start(page);
      await until(page,()=>__selects>=1&&chapter.id===book.chapters[1].id&&!audio.paused&&audio.currentTime>0.2,null,30000);
      assert.equal(await page.evaluate(()=>chapter.text),'Pending second chapter. '.repeat(8).trim());
    }finally{await context.close();}
  }
  console.log('narration-progressive browser tests passed');
};

if(require.main===module){
  const {chromium}=require('playwright-core');
  (async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
    try{await module.exports(browser);}finally{await browser.close();}
  })().catch(e=>{console.error(e);process.exit(1);});
}
