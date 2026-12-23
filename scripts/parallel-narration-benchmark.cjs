// Dual-engine narration feasibility benchmark for Issue #26 (manual; not part of CI; not used by the app).
// Renders the same chapter's spoken groups (the app's own spokenGroups()) with one or more bundled
// voice engines through reader/narration-pool.js, which delivers groups strictly in chapter order.
//
//   python scripts/serve_smoke.py &   # after scripts/prepare.py has downloaded the voice model
//   node scripts/parallel-narration-benchmark.cjs --pairs 3 --chars 2000 --alternatives 2x1 --out parallel.jsonl
//
// Configurations are "<engines>x<threads>": threads is 1 (voice-worker.js?single) or the worker's
// default (2 threads on a 4-8 core machine). Runs are interleaved (1x2, 2x2, alternatives, repeated), each
// in a fresh browser context: the engines start cold, the operating system file cache is warm after
// one discarded priming run.
//
// Measured per run (raw JSON line each): engine start-up, first group, total time and preparation per
// second of audio; per-group completion and in-order delivery times; out-of-order completions and the
// most groups buffered; main-thread lag; peak RSS and CPU time of the whole Chromium process tree;
// RSS after the engines are terminated; per-group and final WAV SHA-256. Playback at 1x, 1.5x and 2x
// is replayed from the delivery times with the app's adaptive start policy (underruns, stalled seconds).
// Extra trials: cancellation after two groups, and an engine that fails mid-chapter.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const crypto=require('node:crypto');
const N=require('../reader/narration-progressive.js');

const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,all)=>v.startsWith('--')?[...a,[v.slice(2),all[i+1]?.startsWith('--')?'':all[i+1]]]:a,[]));
const pairs=Number(args.pairs||3),chars=Number(args.chars||2000),out=args.out||'parallel-narration.jsonl';
const alternatives=(args.alternatives??'2x1').split(',').filter(Boolean);
// --trials-only: run only the cancellation and failure trials; compare with normal runs already in --out.
const trialsOnly='trials-only' in args;
const voice=args.voice||'af_heart';
const executablePath=process.env.CHROME_BIN||'/opt/pw-browsers/chromium';

// Fixed, original text (deterministic), the same generator as scripts/narration-benchmark.cjs.
const sentences=[
  'The lighthouse keeper climbed the spiral stairs before dawn, counting each step out of habit.',
  'Below, the harbour was still, and the fishing boats rocked gently against their moorings.',
  '"Do you think the storm will come tonight?" Maya asked, pulling her coat tighter.',
  'He did not answer at once; instead he studied the long grey line of cloud on the horizon.',
  'Gulls wheeled overhead, crying out over the rocks where the tide had left small silver pools.',
  'By midday the wind had turned, and the first heavy drops began to darken the stone path.',
  'In the village, shutters closed one by one, and lamps glowed behind the misted windows.',
  'Somewhere a dog barked twice, then fell silent as the rain grew louder on the rooftops.',
];
function chapterText(target){
  const paras=[];let total=0,i=0;
  while(total<target){
    const p=[];for(let k=0;k<4;k++){const s=sentences[i%sentences.length].replace('The ',i%3?'The ':'That morning the ').replace('.',' ('+(i+1)+').');p.push(s);i++;}
    const t=p.join(' ');paras.push(t);total+=t.length+2;
  }
  return paras.join('\n\n');
}
const TEXT=chapterText(chars);

// Whole Chromium process tree (every descendant of this Node process, which launches Chromium):
// RSS (bytes) and CPU time (seconds) from /proc. Node itself is not counted.
const tick=100,page_=4096;
function tree(rootPid){
  const procs=new Map();
  for(const d of fs.readdirSync('/proc')){
    if(!/^\d+$/.test(d))continue;
    try{
      const stat=fs.readFileSync('/proc/'+d+'/stat','utf8'),f=stat.slice(stat.lastIndexOf(')')+2).split(' ');
      const rss=Number(fs.readFileSync('/proc/'+d+'/statm','utf8').split(' ')[1])*page_;
      procs.set(Number(d),{ppid:Number(f[1]),cpu:(Number(f[11])+Number(f[12]))/tick,rss});
    }catch{}
  }
  const keep=new Set([rootPid]);let grew=true;
  while(grew){grew=false;for(const [pid,p] of procs)if(!keep.has(pid)&&keep.has(p.ppid)){keep.add(pid);grew=true;}}
  keep.delete(rootPid);
  let rss=0,cpu=0;for(const pid of keep){const p=procs.get(pid);if(p){rss+=p.rss;cpu+=p.cpu;}}
  return {rss,cpu};
}
const MiB=b=>+(b/1048576).toFixed(0);

// Runs in the page. Engines are bundled voice workers with the app's message format (compact PCM).
async function pageRun({config,voice,mode}){
  const [engines,threads]=config.split('x').map(Number);
  const groups=spokenGroups();
  const make=()=>{
    const w=new Worker('voice-worker.js'+(threads===1?'?single':''),{type:'module'});
    const e={dead:false,pending:null,
      call(msg){return new Promise((ok,no)=>{
        if(e.dead)return no(Error('engine stopped'));
        e.pending={ok,no};
        w.onmessage=ev=>{const p=e.pending;e.pending=null;if(!p)return;ev.data.error?p.no(Error(ev.data.error)):p.ok(ev.data);};
        w.onerror=ev=>{const p=e.pending;e.pending=null;e.dead=true;p?.no(Error(ev.message||'worker error'));};
        w.postMessage(msg);
      });},
      // Terminating a worker fires no event: reject its request so the pool can retire it.
      kill(){e.dead=true;w.terminate();const p=e.pending;e.pending=null;p?.no(Error('engine stopped'));}};
    return e;
  };
  const lag=[];let last=performance.now();
  const timer=setInterval(()=>{const now=performance.now();lag.push(now-last-50);last=now;},50);
  let longTasks=0;const obs=new PerformanceObserver(l=>{longTasks+=l.getEntries().length;});
  try{obs.observe({entryTypes:['longtask']});}catch{}
  const pool=Array.from({length:engines},make);
  const s0=performance.now();
  const warm=await Promise.all(pool.map(async e=>{await e.call({voice,warm:true});return performance.now()-s0;}));
  const startup=performance.now()-s0;
  const t0=performance.now(),doneAt=[],deliveredAt=[],clips=[];
  // The run is cancelled through an AbortSignal. Each render has its own signal: when the pool aborts it
  // (cancel, failure, time-out) this caller terminates that engine, so the pool owns no workers.
  const control=new AbortController();
  let killedAt=null,afterCancel=0,dispatchedAfterCancel=0;
  const render=(e,i,signal)=>{
    if(control.signal.aborted)dispatchedAfterCancel++; // counted where render is actually called
    // Never start work on an aborted signal: an abort before this point fires no listener.
    if(signal.aborted)return Promise.reject(Error('cancelled before start'));
    signal.addEventListener('abort',()=>e.kill(),{once:true});
    return e.call({voice:groups[i][2],text:groups[i][0],compact:true}).then(d=>{doneAt[i]=performance.now()-t0;return d;});
  };
  const result=await StoryNarrationPool.runOrdered({count:groups.length,engines:pool,render,signal:control.signal,
    onResult:(i,d)=>{
      if(control.signal.aborted)afterCancel++;
      deliveredAt[i]=performance.now()-t0;clips[i]={pcm:d.pcm,hz:d.hz};
      if(mode==='cancel'&&i===1){control.abort();for(const e of pool)e.kill();killedAt=performance.now()-t0;}
      if(mode==='fail'&&i===0&&pool[1]){pool[1].kill();killedAt=performance.now()-t0;}
    }}).catch(e=>({error:String(e.message||e)}));
  const total=performance.now()-t0;
  await new Promise(r=>setTimeout(r,1500)); // late messages after cancellation would arrive here
  clearInterval(timer);obs.disconnect();
  const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
  const hashes=[],audioSeconds=[];
  for(const c of clips){if(!c)break;hashes.push(hex(await crypto.subtle.digest('SHA-256',c.pcm.buffer)));audioSeconds.push(c.pcm.length/c.hz);}
  let wav=null;
  if(clips.length===groups.length&&clips.every(Boolean)){
    // Same assembly as read(): each group's PCM, then its pause, except after the last group.
    const parts=[],hz=clips[0].hz;
    clips.forEach((c,i)=>{parts.push(new Blob([c.pcm]));if(i+1<groups.length)parts.push(new Blob([new Int16Array(Math.round(groups[i][1]*hz))]));});
    wav=hex(await crypto.subtle.digest('SHA-256',await wave(parts,hz).arrayBuffer()));
  }
  for(const e of pool)e.kill();
  const sorted=[...lag].sort((a,b)=>a-b);
  return {groups:groups.map(g=>({chars:g[0].length,pause:g[1]})),warm:warm.map(Math.round),startupMs:Math.round(startup),
    totalMs:Math.round(total),doneAt:doneAt.map(Math.round),deliveredAt:deliveredAt.map(Math.round),audioSeconds,hashes,wav,
    stats:result.stats||null,error:result.error||null,cancelled:!!result.cancelled,killedAt,afterCancel,dispatchedAfterCancel,
    lagP95:Math.round(sorted[Math.floor(sorted.length*0.95)]||0),lagMax:Math.round(sorted.at(-1)||0),longTasks,
    cores:navigator.hardwareConcurrency,deviceMemory:navigator.deviceMemory??null,isolated:crossOriginIsolated};
}

// Replays playback from the delivery times with the app's adaptive start and resume policy.
// The rate is the effective one (elapsed time per character delivered), not the sum of per-group times,
// which double-counts overlapping work on two engines.
function replay(run,rate){
  const n=run.deliveredAt.length,len=run.groups.map((g,i)=>run.audioSeconds[i]+(i+1<n?g.pause:0));
  const end=[];len.reduce((a,b,i)=>(end[i]=a+b),0);
  const chars=run.groups.map(g=>g.chars),totalChars=chars.reduce((a,b)=>a+b,0);
  const decide=(k,at,t)=>{
    const ready=chars.slice(0,k).reduce((a,b)=>a+b,0),prepared=end[k-1]||0;
    return N.adaptiveDecision({complete:k===n,bufferedSeconds:Math.max(0,prepared-at),remainingChars:totalChars-ready,
      nextGroupChars:chars[k]||0,msPerChar:t/ready,measuredThisRun:true,audioSecondsPerChar:prepared/ready,rate}).play;
  };
  let playing=false,pos=0,clock=0,first=null,stalls=0,stalled=0,stallStart=null;
  for(let k=1;k<=n;k++){
    const t=run.deliveredAt[k-1];
    if(playing){
      // Play from the last event to this delivery, unless the prepared audio runs out first.
      const runOut=clock+(end[k-2]-pos)/rate*1000;
      if(runOut<t){pos=end[k-2];playing=false;stalls++;stallStart=runOut;}
      else pos+=(t-clock)/1000*rate;
    }
    clock=t;
    if(!playing&&decide(k,pos,t)){
      if(first===null)first=t;
      if(stallStart!==null){stalled+=t-stallStart;stallStart=null;}
      playing=true;
    }
  }
  return {rate,firstSpeechMs:first,underruns:stalls,stalledSeconds:+(stalled/1000).toFixed(1)};
}

async function trial(browser,config,mode){
  const proc=process.pid;
  const context=await browser.newContext();
  await context.addInitScript(()=>{try{localStorage.setItem('radio:writing-tutorial-v1','seen');}catch{}});
  const page=await context.newPage();
  page.on('pageerror',e=>console.error('pageerror',e.message));
  await page.goto('http://127.0.0.1:8000');
  await page.waitForFunction(()=>window.srLibraryReady);
  await page.addScriptTag({url:'/narration-pool.js'});
  await page.evaluate(async text=>{
    view(true);$('text').value=text;$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));view(false);
    await new Promise(r=>setTimeout(r,500));stop();
  },TEXT);
  await new Promise(r=>setTimeout(r,1000));
  const before=tree(proc);let peak=before.rss;
  const sampler=setInterval(()=>{peak=Math.max(peak,tree(proc).rss);},250);
  const started=Date.now();
  const r=await page.evaluate(pageRun,{config,voice,mode});
  const wall=(Date.now()-started)/1000;
  clearInterval(sampler);const after=tree(proc);peak=Math.max(peak,after.rss);
  await new Promise(res=>setTimeout(res,3000));const cleaned=tree(proc);
  await context.close();await new Promise(res=>setTimeout(res,1000));const closed=tree(proc);
  const audio=r.audioSeconds.reduce((a,b)=>a+b,0)+r.groups.slice(0,-1).reduce((a,g)=>a+g.pause,0);
  const row={config,mode,startupMs:r.startupMs,warmMs:r.warm,firstGroupMs:r.deliveredAt[0]??null,totalMs:r.totalMs,
    audioSeconds:+audio.toFixed(1),prepPerAudio:mode==='normal'?+(r.totalMs/1000/audio).toFixed(2):null,
    groups:r.groups.length,outOfOrder:r.stats?.outOfOrder??null,maxBuffered:r.stats?.maxBuffered??null,maxAhead:r.stats?.maxAhead??null,retired:r.stats?.retired??null,
    lagP95Ms:r.lagP95,lagMaxMs:r.lagMax,longTasks:r.longTasks,
    rssBeforeMiB:MiB(before.rss),rssPeakMiB:MiB(peak),rssAfterTerminateMiB:MiB(cleaned.rss),rssAfterCloseMiB:MiB(closed.rss),
    avgCoresBusy:+((after.cpu-before.cpu)/wall).toFixed(2),
    playback:mode==='normal'?[1,1.5,2].map(rate=>replay(r,rate)):null,
    wav:r.wav,hashes:r.hashes,doneAt:r.doneAt,deliveredAt:r.deliveredAt,
    error:r.error,cancelled:r.cancelled,killedAtMs:r.killedAt===null?null:Math.round(r.killedAt),deliveredAfterCancel:r.afterCancel,dispatchedAfterCancel:r.dispatchedAfterCancel,dispatched:r.stats?.dispatched??null,
    env:{cores:r.cores,deviceMemory:r.deviceMemory,isolated:r.isolated}};
  fs.appendFileSync(out,JSON.stringify(row)+'\n');
  console.log(JSON.stringify({config,mode,startupMs:row.startupMs,firstGroupMs:row.firstGroupMs,totalMs:row.totalMs,prepPerAudio:row.prepPerAudio,
    rssPeakMiB:row.rssPeakMiB,rssAfterTerminateMiB:row.rssAfterTerminateMiB,avgCoresBusy:row.avgCoresBusy,lagMaxMs:row.lagMaxMs,
    outOfOrder:row.outOfOrder,maxBuffered:row.maxBuffered,error:row.error,deliveredAfterCancel:row.deliveredAfterCancel,
    playback:row.playback?.map(p=>p.rate+'x:'+p.firstSpeechMs+'ms/'+p.underruns)}));
  return row;
}

(async()=>{
  const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox']});
  try{
    console.log('text',TEXT.length,'characters; priming run (discarded)');
    const prime=await browser.newContext();const p=await prime.newPage();await p.goto('http://127.0.0.1:8000');
    await p.evaluate(()=>new Promise(r=>{const w=new Worker('voice-worker.js',{type:'module'});w.onmessage=()=>{w.terminate();r();};w.postMessage({voice:'af_heart',warm:true});}));
    await prime.close();
    const rows=trialsOnly&&fs.existsSync(out)?fs.readFileSync(out,'utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(r=>r.mode==='normal'):[];
    if(!trialsOnly)for(let i=0;i<pairs;i++)for(const config of ['1x2','2x2',...alternatives])rows.push(await trial(browser,config,'normal'));
    rows.push(await trial(browser,'2x2','cancel'));
    rows.push(await trial(browser,'2x2','fail'));
    // Checks: any problem makes the benchmark exit non-zero, after all rows are written.
    const problems=[];
    const ref=rows.find(r=>r.config==='1x2'&&r.mode==='normal');
    if(!ref||!ref.wav)problems.push('no complete single-engine reference run');
    for(const r of rows){
      const label=r.config+' '+r.mode;
      if(r.mode==='cancel'){
        if(!r.cancelled)problems.push(label+': run did not report cancelled');
        if(r.error)problems.push(label+': unexpected error '+r.error);
        if(r.deliveredAfterCancel)problems.push(label+': '+r.deliveredAfterCancel+' groups delivered after cancel');
        if(r.dispatchedAfterCancel)problems.push(label+': '+r.dispatchedAfterCancel+' groups dispatched after cancel');
        continue;
      }
      if(r.error)problems.push(label+': unexpected error '+r.error);
      if(r.hashes.length!==r.groups||!r.wav)problems.push(label+': incomplete ('+r.hashes.length+' of '+r.groups+' groups)');
      if(r.mode==='fail'&&r.retired!==1)problems.push(label+': expected one retired engine, got '+r.retired);
      if(!ref)continue;
      const same=r.hashes.filter((h,i)=>h===ref.hashes[i]).length;
      console.log('equivalence',label,'groups identical',same+'/'+ref.hashes.length,'final WAV identical',r.wav===ref.wav);
      if(same!==ref.hashes.length||r.wav!==ref.wav)problems.push(label+': output differs from the single-engine reference');
    }
    if(problems.length){console.error('BENCHMARK FAILED\n'+problems.join('\n'));process.exitCode=1;}
    else console.log('all checks passed');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
