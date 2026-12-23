const assert=require('node:assert/strict');
const {runOrdered}=require('../reader/narration-pool.js');

// Renders are controlled by hand: each call is held until the test resolves or rejects it,
// so the order of completions is exact rather than timer-dependent.
function controlled(){
  const calls=[];
  const render=(engine,i,signal)=>new Promise((resolve,reject)=>{
    const call={engine,i,signal,resolve,reject,aborted:null};
    signal.addEventListener('abort',()=>{call.aborted=signal.reason;});
    calls.push(call);
  });
  const find=i=>calls.filter(c=>c.i===i).at(-1);
  return {calls,render,find};
}
const tick=()=>new Promise(r=>setImmediate(r));
async function settle(p,ms=200){
  return Promise.race([p.then(v=>({value:v}),e=>({error:e})),new Promise(r=>setTimeout(()=>r('pending'),ms))]);
}
const engines=n=>Array.from({length:n},(_,id)=>({id}));

module.exports=(async()=>{
  // In-order delivery while later groups finish first; the window bounds work ahead.
  {
    const c=controlled(),order=[];
    const run=runOrdered({count:6,engines:engines(2),window:3,render:c.render,onResult:(i,v)=>order.push([i,v])});
    await tick();
    assert.deepEqual(c.calls.map(x=>x.i),[0,1]);
    c.find(1).resolve('g1');await tick();
    assert.deepEqual(c.calls.map(x=>x.i),[0,1,2],'engine 2 moves on to group 2');
    c.find(2).resolve('g2');await tick();
    assert.equal(c.calls.length,3,'window of 3 full: no group 3 while group 0 is pending');
    assert.deepEqual(order,[]);
    c.find(0).resolve('g0');await tick();
    assert.deepEqual(order.map(x=>x[0]),[0,1,2]);
    for(const i of [3,4,5]){await tick();c.find(i).resolve('g'+i);}
    const r=(await settle(run)).value;
    assert.deepEqual(order.map(x=>x[1]),['g0','g1','g2','g3','g4','g5']);
    assert.equal(r.cancelled,false);assert.ok(r.stats.maxAhead<=3);assert.ok(r.stats.maxBuffered<=3);assert.ok(r.stats.outOfOrder>=2);
  }
  // The reviewed hang: a fast engine waits on a full window while group 0 is pending; cancel, then
  // group 0 resolves successfully. The run settles at once, nothing is delivered or dispatched later,
  // and every in-flight render is told to stop.
  {
    const c=controlled(),order=[],control=new AbortController();
    const run=runOrdered({count:6,engines:engines(2),window:2,signal:control.signal,render:c.render,onResult:i=>order.push(i)});
    await tick();
    c.find(1).resolve('g1');await tick();
    assert.equal(c.calls.length,2,'engine 2 is idle, waiting for room in the window');
    control.abort();
    const r=await settle(run);
    assert.notEqual(r,'pending','settles without waiting for group 0');
    assert.equal(r.value.cancelled,true);
    assert.equal(c.find(0).aborted,'cancelled','in-flight render is aborted');
    c.find(0).resolve('g0');await tick();await tick();
    assert.deepEqual(order,[],'no delivery after cancel');
    assert.equal(c.calls.length,2,'no dispatch after cancel');
    assert.equal(r.value.stats.dispatched,2);
  }
  // Abort right after runOrdered returns, before any microtask runs: render is never called.
  {
    const c=controlled(),control=new AbortController();
    const run=runOrdered({count:4,engines:engines(2),signal:control.signal,render:c.render,onResult:()=>{}});
    control.abort();
    const r=await settle(run);await tick();await tick();
    assert.equal(r.value.cancelled,true);assert.equal(c.calls.length,0,'no render after an immediate abort');
    assert.equal(r.value.stats.dispatched,0);
  }
  // Cancel synchronously from inside the first render: the second engine's queued render never starts.
  {
    const c=controlled(),control=new AbortController();
    const run=runOrdered({count:4,engines:engines(2),signal:control.signal,
      render:(e,i,signal)=>{const p=c.render(e,i,signal);if(i===0)control.abort();return p;},onResult:()=>{}});
    const r=await settle(run);await tick();await tick();
    assert.equal(r.value.cancelled,true);
    assert.deepEqual(c.calls.map(x=>x.i),[0],'only the render that cancelled was called');
    assert.equal(r.value.stats.dispatched,1);
  }
  // Cancel with a time limit while the caller never settles its render: no time-out fires afterwards.
  {
    const c=controlled(),control=new AbortController();
    const run=runOrdered({count:3,engines:engines(2),timeoutMs:40,signal:control.signal,render:c.render,onResult:()=>{}});
    await tick();control.abort();
    const r=await settle(run);
    await new Promise(res=>setTimeout(res,120));
    assert.equal(r.value.cancelled,true);assert.equal(r.value.stats.timedOut,0,'no time-out after cancel');
    assert.equal(c.calls.length,2);
  }
  // A failure with a time limit clears the other attempts' timers.
  {
    const c=controlled();
    const run=runOrdered({count:3,engines:engines(2),timeoutMs:40,render:c.render,onResult:i=>{if(i===0)throw Error('stop');}});
    await tick();c.find(0).resolve(0);
    const r=await settle(run);
    await new Promise(res=>setTimeout(res,120));
    assert.match(String(r.error),/stop/);
  }
  // Already-cancelled signal: nothing is dispatched.
  {
    const c=controlled(),control=new AbortController();control.abort();
    const r=await settle(runOrdered({count:3,engines:engines(2),signal:control.signal,render:c.render,onResult:()=>{}}));
    assert.equal(r.value.cancelled,true);assert.equal(c.calls.length,0);
  }
  // Start-up failure: an engine whose first render throws synchronously is retired; the other finishes.
  {
    const order=[];
    const r=await settle(runOrdered({count:4,engines:engines(2),
      render:(e,i)=>{if(e.id===1)throw Error('worker failed to start');return Promise.resolve(i);},onResult:i=>order.push(i)}));
    assert.deepEqual(order,[0,1,2,3]);assert.equal(r.value.stats.retired,1);
  }
  // Failure mid-chapter while the other engine waits on the window: its group is retried in order.
  {
    const c=controlled(),order=[];
    const run=runOrdered({count:4,engines:engines(2),window:2,render:c.render,onResult:i=>order.push(i)});
    await tick();
    c.find(1).resolve(1);await tick();
    c.find(0).reject(Error('worker crashed'));await tick();await tick();
    const retried=c.find(0);
    assert.equal(retried.engine.id,1,'group 0 retried on the remaining engine');
    retried.resolve(0);
    for(const i of [2,3]){await tick();c.find(i).resolve(i);}
    const r=await settle(run);
    assert.deepEqual(order,[0,1,2,3]);assert.equal(r.value.stats.retired,1);
  }
  // Every engine fails: the run rejects promptly, after delivering only the groups before the failure.
  {
    const order=[];
    const r=await settle(runOrdered({count:6,engines:engines(2),
      render:async(e,i)=>{if(i>=2)throw Error('out of memory');return i;},onResult:i=>order.push(i)}));
    assert.match(String(r.error),/out of memory/);assert.deepEqual(order,[0,1]);
  }
  // Stalled engine: a render that never settles times out, is aborted, and its group is retried.
  {
    const c=controlled(),order=[];
    const run=runOrdered({count:3,engines:engines(2),timeoutMs:50,
      render:(e,i,signal)=>e.id===0?c.render(e,i,signal):Promise.resolve(i),onResult:i=>order.push(i)});
    const r=await settle(run,1000);
    assert.deepEqual(order,[0,1,2]);
    assert.equal(c.find(0).aborted,'timeout','the stalled render is told to stop');
    assert.equal(r.value.stats.timedOut,1);assert.equal(r.value.stats.retired,1);
  }
  // Every engine stalls: the run fails within the time limit instead of hanging.
  {
    const c=controlled();
    const r=await settle(runOrdered({count:3,engines:engines(2),timeoutMs:30,render:c.render,onResult:()=>{}}),1000);
    assert.match(String(r.error),/timed out/);
    assert.ok(c.calls.every(x=>x.aborted==='timeout'||x.aborted==='failed'));
  }
  // onResult throws: the run fails, other in-flight renders are aborted, nothing more is dispatched.
  {
    const c=controlled();
    const run=runOrdered({count:5,engines:engines(2),render:c.render,onResult:i=>{if(i===0)throw Error('storage full');}});
    await tick();
    c.find(1).resolve(1);await tick();
    c.find(0).resolve(0);
    const r=await settle(run);
    assert.match(String(r.error),/storage full/);
    const before=c.calls.length;
    for(const x of c.calls.filter(x=>x.i>1))assert.equal(x.aborted,'failed');
    for(const x of c.calls)x.resolve('late');await tick();await tick();
    assert.equal(c.calls.length,before,'no dispatch after the failure');
  }
  // One engine reproduces the single-engine order and never buffers more than one group.
  {
    const order=[];
    const r=(await settle(runOrdered({count:5,engines:engines(1),render:async(e,i)=>i,onResult:i=>order.push(i)}))).value;
    assert.deepEqual(order,[0,1,2,3,4]);assert.equal(r.stats.outOfOrder,0);assert.equal(r.stats.maxBuffered,1);
  }
  // Zero groups, and no engines.
  {
    const r=await settle(runOrdered({count:0,engines:engines(2),render:()=>{throw Error('unused');},onResult:()=>{throw Error('unused');}}));
    assert.equal(r.value.cancelled,false);
    const none=await settle(runOrdered({count:2,engines:[],render:()=>{throw Error('unused');},onResult:()=>{}}));
    assert.match(String(none.error),/No speech engine/);
  }
  console.log('narration-pool unit tests passed');
})();
if(require.main===module)module.exports.catch(e=>{console.error(e);process.exit(1);});
