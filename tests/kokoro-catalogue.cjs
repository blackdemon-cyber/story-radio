const assert=require('node:assert/strict');
module.exports=async browser=>{
  const page=await browser.newPage();
  try{
    await page.goto('http://127.0.0.1:8000');
    await page.waitForFunction(()=>window.srLibraryReady);
    const result=await page.evaluate(async()=>{
      const api=window.storyRadioVoices;
      const ids=api.list({available:true}).map(v=>v.id);
      if(!api.setFavourite('bf_lily',true))throw Error('Favourite failed');
      const w=new Worker('voice-worker.js',{type:'module'});
      const durations=[];
      try{
        for(const voice of ids){
          const start=performance.now();
          const data=await new Promise((resolve,reject)=>{
            const timeout=setTimeout(()=>reject(Error('Timeout '+voice)),60000);
            w.onmessage=e=>{clearTimeout(timeout);resolve(e.data);};
            w.onerror=e=>reject(Error(e.message));
            w.postMessage({voice,text:'The little boat sailed home.'});
          });
          if(data.error||data.hz!==24000||data.samples.length<6000||
            !data.samples.every(Number.isFinite)||!data.samples.some(x=>Math.abs(x)>.01))
            throw Error(voice+' '+(data.error||'invalid audio'));
          durations.push([voice,Math.round(performance.now()-start),data.samples.length]);
        }
      }finally{w.terminate();}
      return [api.list().length,api.list({language:'en-US'}).length,api.list({accent:'British'}).length,
        ids.every(id=>Object.hasOwn(names,id)),api.list({available:false}).every(v=>!Object.hasOwn(names,v.id)),durations];
    });
    const timings=result.pop();
    console.log('KOKORO_AUDIO',JSON.stringify(timings));
    assert.equal(timings.length,28);
    assert.deepEqual(result,[54,20,8,true,true]);
    await page.reload();
    assert.deepEqual(await page.evaluate(()=>storyRadioVoices.list({favouritesOnly:true}).map(v=>v.id)),['bf_lily']);
  }finally{await page.close();}
};
