// Narration benchmark for Issue #26 (manual; not part of CI). Runs the same chapter through the real
// voice engine with progressive narration off and on, each run in a fresh browser context (cold engine,
// empty caches), and writes one raw JSON line per run.
//
//   python scripts/serve_smoke.py &   # after scripts/prepare.py has downloaded the voice model
//   node scripts/narration-benchmark.cjs --chapter short --repeat 2 --modes off,on --out narration-benchmark.jsonl
//   node scripts/narration-benchmark.cjs --chapter short --repeat 2 --modes on,on+parallel --out parallel-playback.jsonl
//
// Measured per run: time to first speech, total generation time, underruns (count and stalled seconds
// while playback wanted to continue), peak browser RSS (ps, all Chromium processes), peak segment size.
const {chromium}=require('playwright-core');
const {execSync}=require('node:child_process');
const fs=require('node:fs');

const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,all)=>v.startsWith('--')?[...a,[v.slice(2),all[i+1]]]:a,[]));
const chapter=args.chapter||'short',repeat=Number(args.repeat||2),modes=(args.modes||'off,on').split(','),out=args.out||'narration-benchmark.jsonl';

// Fixed, original text (deterministic): about 700 characters (short) or 8,000 characters (long).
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
function chapterText(chars){
  const paras=[];let total=0,i=0;
  while(total<chars){
    const p=[];for(let k=0;k<4;k++){const s=sentences[i%sentences.length].replace('The ',i%3?'The ':'That morning the ').replace('.',' ('+(i+1)+').');p.push(s);i++;}
    const t=p.join(' ');paras.push(t);total+=t.length+2;
  }
  return paras.join('\n\n');
}
const TEXT=chapterText(chapter==='long'?8000:700);

function rssKb(){
  try{return Number(execSync("ps -eo rss,comm | awk '/chrom|headless/ {s+=$1} END {print s}'").toString().trim())||0;}catch{return 0;}
}

async function run(browser,mode,index){
  const context=await browser.newContext();
  // Modes: off, on (progressive narration), and either with "+parallel" (two-engine preparation).
  await context.addInitScript(([on,parallel])=>{
    try{localStorage.setItem('radio:writing-tutorial-v1','seen');if(on)localStorage.setItem('radio:progressive-narration','true');
      if(parallel)localStorage.setItem('radio:parallel-narration','true');}catch{}
  },[mode.startsWith('on'),mode.includes('+parallel')]);
  const page=await context.newPage();
  page.on('pageerror',e=>console.error('pageerror',e.message));
  await page.goto('http://127.0.0.1:8000');
  await page.waitForFunction(()=>window.srLibraryReady);
  await page.evaluate(async text=>{
    view(true);$('text').value=text;$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));view(false);
    await new Promise(r=>setTimeout(r,500));
    const b=window.__bench={t0:0,firstSpeech:null,groups:[],states:[],genDone:null,handoff:null};
    const original=renderSpeech;
    window.renderSpeech=async(line,voice,ticket)=>{const clip=await original(line,voice,ticket);b.groups.push(performance.now()-b.t0);return clip;};
    document.addEventListener('sr-narration-state',e=>b.states.push([performance.now()-b.t0,e.detail.state]));
    audio.addEventListener('playing',()=>{b.firstSpeech??=performance.now()-b.t0;});
    setInterval(()=>{if(activeProgressive)b.peakSegment=Math.max(b.peakSegment||0,activeProgressive.peakSegmentBytes);},100);
  },TEXT);
  let peak=0;const sampler=setInterval(()=>{peak=Math.max(peak,rssKb());},250);
  await page.evaluate(()=>{__bench.t0=performance.now();$('play').click();});
  // Done when generation has finished and the full recording is attached.
  await page.waitForFunction(()=>!generating&&url&&!activeProgressive&&audio.readyState>=1,null,{timeout:60*60*1000,polling:100});
  // The first "playing" event can follow the attach by a moment; wait briefly so it is recorded.
  await page.waitForFunction(()=>__bench.firstSpeech!==null,null,{timeout:10000,polling:50}).catch(()=>{});
  clearInterval(sampler);peak=Math.max(peak,rssKb());
  const r=await page.evaluate(async()=>{
    const b=__bench,end=performance.now()-b.t0;
    // Two-engine preparation does not call renderSpeech: take group times from the narration diagnostics.
    if(!b.groups.length)b.groups=JSON.parse(srNarrationDiagnostics()).events.filter(e=>e.event==='group').map(e=>e.t+narrationLogStart-b.t0);
    const bytes=await (await fetch(url)).arrayBuffer();
    const recordingSha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
    // Stalls: time spent in "buffering" (playback wanted but no prepared audio) before the handover.
    let stalls=0,stalled=0,since=null;
    for(const [t,s] of b.states){
      if(s==='buffering'&&since===null){since=t;stalls++;}
      else if(s!=='buffering'&&since!==null){stalled+=t-since;since=null;}
    }
    if(since!==null)stalled+=end-since;
    return {groups:b.groups.length,firstSpeechMs:b.firstSpeech===null?null:Math.round(b.firstSpeech),
      generationMs:Math.round(b.groups.at(-1)),attachedMs:Math.round(end),underruns:stalls,stalledSeconds:+(stalled/1000).toFixed(1),
      recordingSha256,audioSeconds:+audio.duration.toFixed(1),peakSegmentMiB:+((b.peakSegment||0)/1048576).toFixed(2),states:b.states.map(([t,s])=>[Math.round(t),s])};
  });
  const result={chapter,mode,run:index+1,chars:TEXT.length,...r,peakBrowserRssMiB:Math.round(peak/1024),
    cpus:require('node:os').cpus().length,date:new Date().toISOString()};
  fs.appendFileSync(out,JSON.stringify(result)+'\n');
  console.log(JSON.stringify({...result,states:undefined}));
  await context.close();
  return result;
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  try{
    // Alternate modes so drift in machine load affects both equally.
    for(let i=0;i<repeat;i++)for(const mode of modes)await run(browser,mode,i);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
