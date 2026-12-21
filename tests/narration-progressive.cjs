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
  function stub(){
    const client={
      postMessage(message){
        if(message.warm)return;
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
    StoryNarration.adaptiveDecision=s=>window.__policy==='always'&&s.bufferedSeconds>0?{play:true,reason:'test'}:real(s);
    document.addEventListener('sr-narration-state',e=>tts.events.push(e.detail.state));
    const audio=document.getElementById('audio');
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
      await page.evaluate(t=>narrationSeek(t),target);
      await until(page,()=>__tts.events.at(-1)==='buffering');
      assert.ok(Math.abs(await page.evaluate(()=>narrationTime())-target)<0.01);
      await releaseAll(page);await handedOver(page);
      const at=await page.evaluate(()=>audio.currentTime);
      assert.ok(at>=target-0.05&&at<target+1,'continues from the requested position, got '+at+' for '+target);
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
      assert.match(await page.evaluate(()=>$('status').textContent),/Preparing the full chapter/);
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
  console.log('narration-progressive browser tests passed');
};

if(require.main===module){
  const {chromium}=require('playwright-core');
  (async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
    try{await module.exports(browser);}finally{await browser.close();}
  })().catch(e=>{console.error(e);process.exit(1);});
}
