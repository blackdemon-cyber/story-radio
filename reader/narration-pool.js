// Experimental: ordered speech rendering across several engines (#26). Used by the off-by-default
// two-engine preparation option (player.js) and by scripts/parallel-narration-benchmark.cjs.
//
// Groups are dispatched in chapter order and results are delivered strictly in order, so the
// caller sees the same contiguous sequence as with one engine. Work ahead of the next group to
// deliver is bounded (in flight plus waiting to be reordered).
//
// Ownership: the pool never creates or terminates engines, and never calls render once the run has
// ended or the render's signal is aborted. Each render gets its own AbortSignal;
// the pool aborts it when the run is cancelled, fails or the render times out, and the caller
// stops that engine's work (for a worker: terminate it). A caller must also check signal.aborted
// before starting work, and stop idle or retired engines itself when the run ends. A render that rejects or times out retires
// its engine and the group is retried on the remaining engines; with none left the run fails.
//
// Settlement is bounded: the returned promise settles as soon as the run is cancelled, fails or
// finishes, without waiting for in-flight renders. Their late results are ignored.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.StoryNarrationPool=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  // count: groups. engines: values passed to render. render(engine,index,signal) resolves with the
  // group's result. onResult(index,value) runs once per group, in order; if it throws, the run fails.
  // signal: optional AbortSignal that cancels the run. window: most groups beyond the next undelivered
  // one that may be in flight or buffered (default engines + 1). timeoutMs: optional per-render limit.
  // Resolves {cancelled,stats}; rejects with the failure.
  function runOrdered({count,engines,render,onResult,signal,window,timeoutMs}){
    const limit=Math.max(1,window??engines.length+1);
    const stats={dispatched:0,maxAhead:0,maxBuffered:0,outOfOrder:0,retired:0,timedOut:0,lateIgnored:0};
    let next=0,delivered=0,live=engines.length,state='running';
    const buffer=new Map(),retry=[],waiters=new Set(),inFlight=new Set(),timers=new Set();
    let settle;
    const done=new Promise((resolve,reject)=>{settle={resolve,reject};});
    const wake=()=>{for(const w of [...waiters]){waiters.delete(w);w();}};
    const wait=()=>new Promise(r=>waiters.add(r));
    // Ends the run once: aborts every in-flight render, releases every waiting engine.
    function finish(kind,value){
      if(state!=='running')return;
      state=kind;
      for(const c of [...inFlight])c.abort(kind);
      // A caller may ignore the abort and never settle: its time-outs must not fire later.
      for(const t of timers)clearTimeout(t);
      timers.clear();inFlight.clear();buffer.clear();retry.length=0;
      wake();
      signal?.removeEventListener?.('abort',onAbort);
      if(kind==='failed')settle.reject(value);else settle.resolve({cancelled:kind==='cancelled',stats});
    }
    const onAbort=()=>finish('cancelled');
    if(signal?.aborted){finish('cancelled');return done;}
    signal?.addEventListener?.('abort',onAbort,{once:true});
    if(count===0){finish('complete');return done;}
    if(!engines.length){finish('failed',Error('No speech engine available'));return done;}
    function take(){
      if(retry.length)return retry.shift();
      if(next<count&&next-delivered<limit)return next++;
      return -1;
    }
    function deliver(){
      while(state==='running'&&buffer.has(delivered)){
        const value=buffer.get(delivered);buffer.delete(delivered);
        try{onResult(delivered,value);}
        catch(error){finish('failed',error);return;}
        delivered++;
      }
      if(state==='running'&&delivered>=count){finish('complete');return;}
      wake();
    }
    function attempt(engine,i){
      const control=new AbortController();inFlight.add(control);
      let timer;
      // render runs a microtask later: a cancel in between must still prevent it from starting.
      // dispatched counts actual render calls.
      const work=Promise.resolve().then(()=>{
        if(state!=='running'||control.signal.aborted)throw Error('Speech pool stopped');
        stats.dispatched++;
        return render(engine,i,control.signal);
      });
      const limited=timeoutMs>0?Promise.race([work,new Promise((_,no)=>{
        timer=setTimeout(()=>{
          timers.delete(timer);
          if(state!=='running')return;
          stats.timedOut++;control.abort('timeout');no(Error('Speech engine timed out on group '+i));
        },timeoutMs);
        timers.add(timer);
      })]):work;
      return limited.finally(()=>{clearTimeout(timer);timers.delete(timer);inFlight.delete(control);});
    }
    async function loop(engine){
      while(state==='running'){
        const i=take();
        if(i<0){await wait();continue;}
        stats.maxAhead=Math.max(stats.maxAhead,i-delivered+1);
        let value;
        try{value=await attempt(engine,i);}
        catch(error){
          if(state!=='running')return;
          stats.retired++;live--;retry.push(i);retry.sort((a,b)=>a-b);
          if(!live)finish('failed',error);else wake();
          return;
        }
        if(state!=='running'){stats.lateIgnored++;return;}
        // Finished before an earlier group: held until the earlier groups are delivered.
        if(i>delivered)stats.outOfOrder++;
        buffer.set(i,value);stats.maxBuffered=Math.max(stats.maxBuffered,buffer.size);deliver();
      }
    }
    for(const engine of engines)loop(engine).catch(error=>finish('failed',error));
    return done;
  }
  return {runOrdered};
});
