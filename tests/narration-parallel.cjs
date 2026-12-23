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
  const s=window.__stub={engines:[],sequential:0,mode:{failWarm:[],failAll:false,delay:(id)=>id===0?30:5}};
  document.addEventListener('DOMContentLoaded',()=>{
    // Single-engine path (also the fallback).
    window.createSpeechWorker=()=>{const client={postMessage(m){if(m.warm)return;s.sequential++;
      setTimeout(()=>{if(!client.dead)client.onmessage?.({data:{pcm:pcmFor(m.text),hz:24000}});},2);},terminate(){client.dead=true;}};return client;};
    window.createParallelEngine=()=>{
      const id=s.engines.length;
      const e={id,renders:[],closed:false,
        call(m){
          if(e.closed)return Promise.reject(Error('Voice engine stopped'));
          if(!m.warm)e.renders.push(m.text);
          const fail=(m.warm&&s.mode.failWarm.includes(id))||(s.mode.failAll&&!m.warm);
          return new Promise((ok,no)=>setTimeout(()=>{
            if(e.closed)return no(Error('Voice engine stopped'));
            if(fail)return no(Error('engine failed'));
            ok(m.warm?{ready:true}:{pcm:pcmFor(m.text),hz:24000});
          },m.warm?5:s.mode.delay(id,m.text)));
        },
        close(){e.closed=true;}};
      s.engines.push(e);return e;
    };
  });
}

async function open(browser,{parallel=false,progressive=false,cores=4}={}){
  const context=await browser.newContext();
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
  },TEXT);
  return {context,page};
}
const prepared=page=>page.waitForFunction(()=>!generating&&url&&!activeProgressive&&audio.readyState>=1,null,{timeout:20000});
const recordingHash=page=>page.evaluate(async()=>{
  const bytes=await (await fetch(url)).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
});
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
      assert.equal(await page.evaluate(()=>__stub.engines.every(e=>e.closed)),true,'engines closed after the chapter');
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
  console.log('narration-parallel browser tests passed');
};

if(require.main===module){
  const {chromium}=require('playwright-core');
  (async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
    try{await module.exports(browser);}finally{await browser.close();}
  })().catch(e=>{console.error(e);process.exit(1);});
}
