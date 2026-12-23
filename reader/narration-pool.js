// Experimental, not loaded by the app: ordered speech rendering across several engines.
// Used only by scripts/parallel-narration-benchmark.cjs to measure a dual-engine design (#26).
//
// Groups are dispatched in chapter order and results are delivered strictly in order, so the
// caller sees the same contiguous sequence as with one engine. Work ahead of the next group to
// deliver is bounded (in flight plus waiting to be reordered). A failed engine is retired and its
// group is retried on the remaining engines; with none left the run fails. Cancellation stops
// dispatch at once and no result is delivered after it.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.StoryNarrationPool=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  // engines: objects passed to render. render(engine,index) resolves with the group's result.
  // onResult(index,value) runs in order. cancelled() is checked before every dispatch and delivery.
  // window: most groups beyond the next undelivered one that may be in flight or buffered.
  function runOrdered({count,engines,render,onResult,cancelled=()=>false,window}){
    const limit=Math.max(1,window??engines.length+1);
    const stats={maxAhead:0,maxBuffered:0,outOfOrder:0,retired:0};
    let next=0,delivered=0,live=engines.length,failure=null;
    const buffer=new Map(),retry=[],waiters=new Set();
    const wake=()=>{for(const w of [...waiters]){waiters.delete(w);w();}};
    const wait=()=>new Promise(r=>waiters.add(r));
    function take(){
      if(retry.length)return retry.shift();
      if(next<count&&next-delivered<limit)return next++;
      return -1;
    }
    function deliver(){
      while(buffer.has(delivered)&&!cancelled()){
        const value=buffer.get(delivered);buffer.delete(delivered);
        onResult(delivered,value);delivered++;
      }
      wake();
    }
    async function loop(engine){
      for(;;){
        if(cancelled()||failure)return;
        if(delivered>=count)return;
        const i=take();
        if(i<0){await wait();continue;}
        stats.maxAhead=Math.max(stats.maxAhead,i-delivered+1);
        let value;
        try{value=await render(engine,i);}
        catch(error){
          stats.retired++;live--;retry.unshift(i);retry.sort((a,b)=>a-b);
          if(!live){failure=error;}
          wake();return;
        }
        if(cancelled())return;
        // Finished before an earlier group: held until the earlier groups are delivered.
        if(i>delivered)stats.outOfOrder++;
        buffer.set(i,value);stats.maxBuffered=Math.max(stats.maxBuffered,buffer.size);deliver();
      }
    }
    return Promise.all(engines.map(loop)).then(()=>{
      if(cancelled())return {cancelled:true,stats};
      if(failure&&delivered<count)throw failure;
      if(delivered<count)throw Error('Speech pool stopped at group '+delivered+' of '+count);
      return {cancelled:false,stats};
    });
  }
  return {runOrdered};
});
