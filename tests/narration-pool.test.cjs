const assert=require('node:assert/strict');
const {runOrdered}=require('../reader/narration-pool.js');

// A fake engine finishes each group after a chosen delay, or fails.
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function engines(n){return Array.from({length:n},(_,id)=>({id,busy:0,done:[]}));}

// Exported as a promise so scripts/smoke.cjs can await it.
module.exports=(async()=>{
  // In-order delivery although later groups finish first; work ahead stays within the window.
  {
    const delays=[40,5,5,30,5,5,20,5];let inFlight=0,maxInFlight=0;const order=[];
    const r=await runOrdered({count:delays.length,engines:engines(2),window:3,
      render:async(e,i)=>{inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await sleep(delays[i]);inFlight--;return 'g'+i;},
      onResult:(i,v)=>order.push([i,v])});
    assert.deepEqual(order.map(x=>x[0]),[0,1,2,3,4,5,6,7]);
    assert.deepEqual(order.map(x=>x[1]),delays.map((_,i)=>'g'+i));
    assert.ok(r.stats.maxAhead<=3,'window respected: '+r.stats.maxAhead);
    assert.ok(maxInFlight<=2);
    assert.ok(r.stats.outOfOrder>0,'later groups finished first');
    assert.ok(r.stats.maxBuffered<=3,"buffer bounded by the window: "+r.stats.maxBuffered);
  }
  // One engine reproduces the single-engine order and never buffers.
  {
    const order=[];
    const r=await runOrdered({count:5,engines:engines(1),render:async(e,i)=>{await sleep(1);return i;},onResult:i=>order.push(i)});
    assert.deepEqual(order,[0,1,2,3,4]);assert.equal(r.stats.outOfOrder,0);assert.equal(r.stats.maxBuffered,1);
  }
  // A failed engine is retired; its group is retried on the other engine and order holds.
  {
    const order=[],pool=engines(2);let failed=false;
    const r=await runOrdered({count:6,engines:pool,
      render:async(e,i)=>{await sleep(5);if(e.id===1&&!failed){failed=true;throw Error('worker crashed');}return i;},
      onResult:i=>order.push(i)});
    assert.deepEqual(order,[0,1,2,3,4,5]);assert.equal(r.stats.retired,1);
  }
  // Every engine fails: the run rejects after delivering only the groups that succeeded, in order.
  {
    const order=[];
    await assert.rejects(runOrdered({count:6,engines:engines(2),
      render:async(e,i)=>{await sleep(2);if(i>=2)throw Error('out of memory');return i;},onResult:i=>order.push(i)}),/out of memory/);
    assert.deepEqual(order,[0,1]);
  }
  // Cancellation: no dispatch and no delivery after it, and the run reports cancelled.
  {
    let cancel=false;const order=[],started=[];
    const run=runOrdered({count:20,engines:engines(2),cancelled:()=>cancel,
      render:async(e,i)=>{started.push(i);await sleep(10);return i;},onResult:i=>order.push(i)});
    await sleep(25);cancel=true;const atCancel={started:started.length,delivered:order.length};
    const r=await run;await sleep(30);
    assert.equal(r.cancelled,true);
    assert.equal(order.length,atCancel.delivered,'nothing delivered after cancel');
    assert.equal(started.length,atCancel.started,'nothing dispatched after cancel');
    assert.ok(started.length<20);
  }
  // Zero groups resolves at once.
  {
    const r=await runOrdered({count:0,engines:engines(2),render:async()=>{throw Error('unused');},onResult:()=>{throw Error('unused');}});
    assert.equal(r.cancelled,false);
  }
  console.log('narration-pool unit tests passed');
})();
if(require.main===module)module.exports.catch(e=>{console.error(e);process.exit(1);});
