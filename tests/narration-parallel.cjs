const assert=require('node:assert/strict');

// Two-engine preparation (experimental, desktop only, off by default) with deterministic stub engines.
// Each stub renders a tone whose length and pitch follow the text, so both paths produce comparable bytes.
const url='http://127.0.0.1:8000';
const TEXT=['The rain came early to the harbour town that year.','Mara counted the boats from the lighthouse window.',
  'Seven had left at dawn and only five had come back.','She wrote their names in the log and waited for the others.',
  'By evening the fog had swallowed the breakwater whole.','A bell rang somewhere beyond it, slow and patient.'].join('\n\n');

function installStubs(){
  try{localStorage.setItem('radio:writing-tutorial-v1','seen');}catch{}
  const pcmFor=text=>{
    const n=text.length*240,pcm=new Int16Array(n);let seed=0;
    for(const c of text)seed=(seed*31+c.charCodeAt(0))%997;
    const step=2*Math.PI*(200+seed)/24000;for(let i=0;i<n;i++)pcm[i]=Math.round(8000*Math.sin(i*step));
    return pcm;
  };
  const s=window.__stub={engines:[],sequential:0,open:()=>s.engines.filter(e=>!e.closed).length,
    mode:{failWarm:[],failAll:false,throwCreate:[],warmDelay:5,stall:null,failAfter:null,delay:(id)=>id===0?30:5}};
  document.addEventListener('DOMContentLoaded',()=>{
    // Single-engine path (also the fallback).
    window.createSpeechWorker=()=>{const client={postMessage(m){if(m.warm)return;s.sequential++;
      setTimeout(()=>{if(!client.dead)client.onmessage?.({data:{pcm:pcmFor(m.text),hz:24000}});},2);},terminate(){client.dead=true;}};return client;};
    let created=0;
    window.createParallelEngine=()=>{
      if(s.mode.throwCreate.includes(created++))throw new DOMException('too many workers','QuotaExceededError');
      const id=s.engines.length;
      const e={id,renders:[],closed:false,
        call(m){
          if(e.closed)return Promise.reject(Error('Voice engine stopped'));
          if(!m.warm)e.renders.push(m.text);
          const fail=(m.warm&&s.mode.failWarm.includes(id))||(s.mode.failAll&&!m.warm)||(!m.warm&&s.mode.failAfter?.(id,e.renders.length));
          // A stalled engine never answers (until it is closed).
          if(!m.warm&&s.mode.stall?.(id,e.renders.length))return new Promise((_,no)=>{e.onClose=()=>{if(!s.mode.ignoreClose)no(Error('Voice engine stopped'));};});
          return new Promise((ok,no)=>setTimeout(()=>{
            if(e.closed)return no(Error('Voice engine stopped'));
            if(fail)return no(Error('engine failed'));
            ok(m.warm?{ready:true}:{pcm:pcmFor(m.text),hz:24000});
          },m.warm?s.mode.warmDelay:s.mode.delay(id,m.text)));
        },
        close(){if(e.closed)return;e.closed=true;e.onClose?.();}};
      s.engines.push(e);return e;
    };
  });
}

async function open(browser,{parallel=false,progressive=false,cores=4,text=TEXT,agent=null}={}){
  const context=await browser.newContext();
  if(agent)await context.addInitScript(agent);
  await context.addInitScript(cores=>{Object.defineProperty(Navigator.prototype,'hardwareConcurrency',{configurable:true,get:()=>cores});},cores);
  await context.addInitScript(installStubs);
  await context.addInitScript(([parallel,progressive])=>{
    try{if(parallel)localStorage.setItem('radio:parallel-narration','true');if(progressive)localStorage.setItem('radio:progressive-narration','true');}catch{}
  },[parallel,progressive]);
  const page=await context.newPage();
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(url);
  await page.waitForFunction(()=>window.srLibraryReady);
  await page.evaluate(async text=>{
    view(true);$('text').value=text;$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));view(false);
    localStorage.removeItem('radio:time-'+chapter.id);await new Promise(r=>setTimeout(r,300));
  },text);
  return {context,page};
}
const prepared=page=>page.waitForFunction(()=>!generating&&url&&!activeProgressive&&audio.readyState>=1,null,{timeout:20000});
const recordingHash=page=>page.evaluate(async()=>{
  const bytes=await (await fetch(url)).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
});
async function referenceFor(browser,text){
  const {context,page}=await open(browser,{text});
  try{await play(page);await prepared(page);return await recordingHash(page);}finally{await context.close();}
}
const cacheConsistent=page=>page.evaluate(()=>{let sum=0;for(const v of recentSpeech.values())sum+=v.cost;return {sum,bytes:recentSpeechBytes,size:recentSpeech.size};});
const events=page=>page.evaluate(()=>JSON.parse(srNarrationDiagnostics()).events);
const play=page=>page.evaluate(()=>{window.__read=read();window.__read.catch(e=>console.error(e));});

module.exports=async browser=>{
  // Reference: the single-engine recording.
  let reference;
  {
    const {context,page}=await open(browser);
    try{
      const ui=await page.evaluate(()=>({offered:!$('sr-parallel-row').hidden,checked:$('sr-parallel').checked}));
      assert.deepEqual(ui,{offered:true,checked:false},'offered on desktop, off by default');
      await play(page);await prepared(page);
      reference=await recordingHash(page);
      assert.equal(await page.evaluate(()=>__stub.engines.length),0,'off by default: no extra engines');
      assert.ok(await page.evaluate(()=>__stub.sequential>0));
    }finally{await context.close();}
  }
  // Not offered below 4 cores, even with the stored setting on.
  {
    const {context,page}=await open(browser,{parallel:true,cores:2});
    try{
      assert.equal(await page.evaluate(()=>$('sr-parallel-row').hidden&&!parallelEnabled()),true);
      await play(page);await prepared(page);
      assert.equal(await page.evaluate(()=>__stub.engines.length),0);
    }finally{await context.close();}
  }
  // Two engines: in-order delivery, both engines used, the same recording as one engine.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference,'same recording as one engine');
      const used=await page.evaluate(()=>__stub.engines.map(e=>e.renders.length));
      assert.equal(used.length,2);assert.ok(used.every(n=>n>0),'both engines rendered: '+used);
      assert.equal(await page.evaluate(()=>__stub.sequential),0);
      const ev=await events(page);
      assert.deepEqual(ev.filter(e=>e.event==='group').map(e=>e.i),[0,1,2,3,4,5],'groups handled in chapter order');
      const done=ev.find(e=>e.event==='parallel-done');
      assert.equal(done.retired,0);assert.ok(done.outOfOrder>0,'later groups finished first');
      assert.equal(await page.evaluate(()=>__stub.open()),0,'engines closed after the chapter');
      assert.ok(await page.evaluate(()=>localStorage.getItem('radio:preparation-ms-per-character-af_heart-parallel')!==null),'separate stored rate');
    }finally{await context.close();}
  }
  // With progressive narration: listening starts early and the handover recording is unchanged.
  {
    const {context,page}=await open(browser,{parallel:true,progressive:true});
    try{
      await page.evaluate(()=>{const real=StoryNarration.adaptiveDecision;StoryNarration.adaptiveDecision=s=>s.bufferedSeconds>0?{play:true,reason:'test'}:real(s);});
      await play(page);
      await page.waitForFunction(()=>activeProgressive?.started,null,{timeout:20000});
      await prepared(page);
      assert.equal(await recordingHash(page),reference);
    }finally{await context.close();}
  }
  // The second engine fails to start: the chapter completes on one engine with the same recording.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.failWarm=[1];});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      const ev=await events(page);
      assert.equal(ev.find(e=>e.event==='parallel-done').retired,1);
      assert.ok(ev.some(e=>e.event==='engine-retired'&&e.engine===1));
    }finally{await context.close();}
  }
  // Both engines fail: the remaining groups use the single-engine path, and the recording is unchanged.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.failAll=true;});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      const ev=await events(page);
      assert.ok(ev.some(e=>e.event==='parallel-fallback'));
      assert.ok(await page.evaluate(()=>__stub.sequential>0));
      assert.equal(await page.evaluate(()=>localStorage.getItem('radio:preparation-ms-per-character-af_heart-parallel')),null,'no rate stored from a fallback');
    }finally{await context.close();}
  }
  // Cancel during preparation: both engines are closed, nothing more is rendered or handled.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.delay=()=>300;});
      await play(page);
      await page.waitForFunction(()=>__stub.engines.some(e=>e.renders.length>0));
      const at=await page.evaluate(()=>{$('play').click();return {renders:__stub.engines.reduce((n,e)=>n+e.renders.length,0),groups:JSON.parse(srNarrationDiagnostics()).events.filter(e=>e.event==='group').length};});
      await page.waitForTimeout(800);
      const after=await page.evaluate(()=>({closed:__stub.engines.every(e=>e.closed),renders:__stub.engines.reduce((n,e)=>n+e.renders.length,0),
        groups:JSON.parse(srNarrationDiagnostics()).events.filter(e=>e.event==='group').length,generating,status:$('status').textContent,src:audio.getAttribute('src')}));
      assert.deepEqual(after,{closed:true,renders:at.renders,groups:at.groups,generating:false,status:'Ready to listen',src:null});
    }finally{await context.close();}
  }
  // A voice change mid-chapter stops the run; a new run with the other voice completes on fresh engines.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.delay=()=>100;});
      await play(page);
      await page.waitForFunction(()=>__stub.engines.some(e=>e.renders.length>0));
      await page.evaluate(()=>{const other=[...$('voice').options].find(o=>o.value!==$('voice').value&&!o.value.startsWith('android:'));$('voice').value=other.value;$('voice').onchange();__stub.mode.delay=()=>5;});
      assert.equal(await page.evaluate(()=>__stub.engines.every(e=>e.closed)&&!generating),true);
      await play(page);await prepared(page);
      assert.equal(await page.evaluate(()=>__stub.engines.length),4,'a new pair of engines');
      assert.equal(await page.evaluate(()=>__stub.engines.slice(2).every(e=>e.closed)),true);
    }finally{await context.close();}
  }
  // The second engine cannot be created: the chapter continues on the first, nothing is left open.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.throwCreate=[1];});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      const ev=await events(page);
      assert.ok(ev.some(e=>e.event==='engine-retired'&&e.reason==='start'));
      assert.equal(ev.find(e=>e.event==='parallel').engines,1);
      assert.equal(await page.evaluate(()=>__stub.open()),0,'no engine left open');
      assert.equal(await page.evaluate(()=>localStorage.getItem('radio:preparation-ms-per-character-af_heart-parallel')),null,'no two-engine rate after a retired engine');
      assert.equal(await page.evaluate(()=>$('status').textContent),'Reading chapter');
    }finally{await context.close();}
  }
  // Neither engine can be created: the standard engine prepares the chapter.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.throwCreate=[0,1];});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      assert.ok((await events(page)).some(e=>e.event==='parallel-fallback'));
    }finally{await context.close();}
  }
  // The first engine fails to warm up: the second warms and finishes the chapter alone.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.failWarm=[0];});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      const used=await page.evaluate(()=>__stub.engines.map(e=>e.renders.length));
      assert.deepEqual([used[0]>0,used[1]>0],[false,true]);
      assert.equal(await page.evaluate(()=>__stub.open()),0);
    }finally{await context.close();}
  }
  // Cancel while the engines warm up: both close, no render starts, and the next run works.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.warmDelay=400;});
      await play(page);
      await page.waitForFunction(()=>__stub.engines.length>=2);
      await page.evaluate(()=>stop());
      await page.waitForTimeout(900);
      assert.deepEqual(await page.evaluate(()=>({open:__stub.open(),renders:__stub.engines.reduce((n,e)=>n+e.renders.length,0)})),{open:0,renders:0});
      await page.evaluate(()=>{__stub.mode.warmDelay=5;});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      assert.equal(await page.evaluate(()=>__stub.open()),0);
    }finally{await context.close();}
  }
  // A stalled engine times out: it is retired and closed at once, the other finishes, and it is visible.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      // Engine 1 is slowed so the chapter is still preparing when engine 0 is retired.
      await page.evaluate(()=>{parallelGroupTimeoutMs=150;__stub.mode.delay=id=>id===1?100:5;__stub.mode.stall=(id,n)=>id===0&&n===2;});
      await play(page);
      await page.waitForFunction(()=>JSON.parse(srNarrationDiagnostics()).events.some(e=>e.event==='engine-retired'),null,{timeout:5000,polling:10});
      assert.equal(await page.evaluate(()=>__stub.engines[0].closed&&generating),true,'retired engine closed while the chapter continues');
      await prepared(page);
      assert.equal(await recordingHash(page),reference);
      const retiredEvent=(await events(page)).find(e=>e.event==='engine-retired');
      assert.equal(retiredEvent.reason,'timeout');assert.equal(retiredEvent.engine,0);
      assert.equal(await page.evaluate(()=>__stub.open()),0);
    }finally{await context.close();}
  }
  // A worker error after some groups were delivered: the other engine retries in order, then all fail and the
  // standard engine finishes; the recording equals the one-engine recording.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(()=>{__stub.mode.failAfter=(id,n)=>id===1?n>=2:n>=3;});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      const ev=await events(page);
      assert.equal(ev.filter(e=>e.event==='engine-retired').length,2);
      const fallback=ev.find(e=>e.event==='parallel-fallback');
      assert.ok(fallback&&fallback.from>0&&fallback.from<6,'fell back after partial delivery: '+JSON.stringify(fallback));
      assert.deepEqual(ev.filter(e=>e.event==='group').map(e=>e.i),[0,1,2,3,4,5]);
      assert.equal(await page.evaluate(()=>__stub.open()),0);
    }finally{await context.close();}
  }
  // Repeated identical paragraphs on both engines: each line renders once, and the clip cache stays consistent.
  {
    const repeated=Array.from({length:10},(_,i)=>i%3===2?'A different line number '+i+'.':'The same line again and again.').join('\n\n');
    const expected=await referenceFor(browser,repeated);
    const {context,page}=await open(browser,{parallel:true,text:repeated});
    try{
      await page.evaluate(()=>{__stub.mode.delay=()=>20;});
      for(let k=0;k<3;k++){
        await play(page);await prepared(page);
        assert.equal(await recordingHash(page),expected,'run '+k);
        const c=await cacheConsistent(page);
        assert.equal(c.bytes,c.sum,'cache byte count matches its entries: '+JSON.stringify(c));
        await page.evaluate(()=>{stop();localStorage.removeItem('radio:time-'+chapter.id);return result(db.transaction('recordings','readwrite').objectStore('recordings').delete('recent'));});
      }
      const renders=await page.evaluate(()=>__stub.engines.flatMap(e=>e.renders));
      assert.equal(renders.filter(t=>t==='The same line again and again.').length,1,'the repeated line rendered once');
    }finally{await context.close();}
  }
  // Mixed chapter: some groups already in the clip cache. Same recording, consistent cache.
  {
    const {context,page}=await open(browser,{parallel:true});
    try{
      await page.evaluate(async()=>{const groups=spokenGroups();for(const i of [1,4])await renderSpeech(groups[i][0],groups[i][2],sequence);});
      const before=await page.evaluate(()=>__stub.sequential);
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),reference);
      const ev=await events(page);
      assert.deepEqual(ev.filter(e=>e.event==='group'&&e.cached).map(e=>e.i),[1,4]);
      const c=await cacheConsistent(page);assert.equal(c.bytes,c.sum);
      assert.equal(await page.evaluate(n=>__stub.sequential-n,before),0);
    }finally{await context.close();}
  }
  // Mobile and unidentified platforms are not offered the option, even with the setting stored.
  for(const [label,agent] of [
    ['Android browser',()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>({mobile:true,platform:'Android'})});}],
    ['iPad (desktop-class Safari)',()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>undefined});
      Object.defineProperty(Navigator.prototype,'userAgent',{configurable:true,get:()=>'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'});
      Object.defineProperty(Navigator.prototype,'maxTouchPoints',{configurable:true,get:()=>5});}],
    ['userAgentData with an empty platform',()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>({mobile:false,platform:''})});}],
    ['userAgentData with an unknown platform',()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>({mobile:false,platform:'Unknown'})});}],
    ['userAgentData macOS with touch (iPad desktop mode)',()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>({mobile:false,platform:'macOS'})});
      Object.defineProperty(Navigator.prototype,'maxTouchPoints',{configurable:true,get:()=>5});}],
    ['unknown platform',()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>undefined});
      Object.defineProperty(Navigator.prototype,'userAgent',{configurable:true,get:()=>'SomeBrowser/1.0'});}],
    ['Android app bridge',()=>{window.StorySpeech={postMessage(){}};}],
  ]){
    const {context,page}=await open(browser,{parallel:true,agent});
    try{
      assert.equal(await page.evaluate(()=>$('sr-parallel-row').hidden&&!parallelEnabled()),true,label+' is not offered');
    }finally{await context.close();}
  }
  // A desktop browser identified without userAgentData (for example Firefox on Windows) is offered.
  {
    const {context,page}=await open(browser,{agent:()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>undefined});
      Object.defineProperty(Navigator.prototype,'userAgent',{configurable:true,get:()=>'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0'});}});
    try{assert.equal(await page.evaluate(()=>parallelOffered()),true);}finally{await context.close();}
  }
  // Two groups share one line. Engine 0 stalls on it and ignores being closed; engine 1 waits on the shared clip.
  // The scheduler's time-outs retire and close both engines, the standard engine finishes, and no rate is stored.
  const SHARED='The shared line.\n\nThe shared line.\n\nA closing line.';
  {
    const expected=await referenceFor(browser,SHARED);
    const {context,page}=await open(browser,{parallel:true,text:SHARED});
    try{
      await page.evaluate(()=>{parallelGroupTimeoutMs=150;__stub.mode.ignoreClose=true;__stub.mode.delay=id=>id===1?40:5;
        __stub.mode.stall=(id,n)=>id===0&&n===1;});
      await play(page);await prepared(page);
      assert.equal(await recordingHash(page),expected);
      const ev=await events(page);
      const retired=ev.filter(e=>e.event==='engine-retired');
      assert.deepEqual(retired.map(e=>e.reason),['timeout','timeout'],JSON.stringify(retired));
      assert.ok(ev.some(e=>e.event==='parallel-fallback'));
      assert.equal(await page.evaluate(()=>__stub.engines.every(e=>e.closed)),true,'both engines closed');
      assert.equal(await page.evaluate(()=>localStorage.getItem('radio:preparation-ms-per-character-af_heart-parallel')),null);
    }finally{await context.close();}
  }
  // The same shared wait, cancelled: both engines close at once and nothing more is rendered or handled.
  {
    const {context,page}=await open(browser,{parallel:true,text:SHARED});
    try{
      await page.evaluate(()=>{__stub.mode.ignoreClose=true;__stub.mode.delay=id=>id===1?40:5;__stub.mode.stall=(id,n)=>id===0&&n===1;});
      await play(page);
      await page.waitForFunction(()=>__stub.engines.length===2&&__stub.engines[0].renders.length>=1); // engine 1 then waits on the shared clip
      await page.waitForTimeout(100);
      const before=await page.evaluate(()=>({renders:__stub.engines.reduce((n,e)=>n+e.renders.length,0),groups:JSON.parse(srNarrationDiagnostics()).events.filter(e=>e.event==='group').length}));
      await page.evaluate(()=>stop());
      await page.waitForTimeout(400);
      const after=await page.evaluate(()=>({closed:__stub.engines.every(e=>e.closed),generating,
        renders:__stub.engines.reduce((n,e)=>n+e.renders.length,0),groups:JSON.parse(srNarrationDiagnostics()).events.filter(e=>e.event==='group').length,sequential:__stub.sequential}));
      assert.deepEqual(after,{closed:true,generating:false,renders:before.renders,groups:before.groups,sequential:0});
    }finally{await context.close();}
  }
  // A desktop platform named in userAgentData is offered.
  {
    const {context,page}=await open(browser,{agent:()=>{Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get:()=>({mobile:false,platform:'Windows'})});}});
    try{assert.equal(await page.evaluate(()=>parallelOffered()),true);}finally{await context.close();}
  }
  console.log('narration-parallel browser tests passed');
};

if(require.main===module){
  const {chromium}=require('playwright-core');
  (async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
    try{await module.exports(browser);}finally{await browser.close();}
  })().catch(e=>{console.error(e);process.exit(1);});
}
