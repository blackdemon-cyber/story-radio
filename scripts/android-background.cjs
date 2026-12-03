const {execFileSync}=require('node:child_process');
const {readdirSync}=require('node:fs');
const assert=require('node:assert/strict');
const adb=(...args)=>execFileSync('adb',args,{encoding:'utf8'}).trim();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,timeout=120000){
  const end=Date.now()+timeout;
  while(Date.now()<end){const value=await fn();if(value)return value;await delay(500);}
  throw Error('Timed out waiting for '+fn);
}
(async()=>{
  const dir='launcher/android/build/outputs/apk/debug';
  adb('install','-r',dir+'/'+readdirSync(dir).find(name=>name.endsWith('.apk')));
  const pkg='io.github.blackdemoncyber.storyradio.preview';
  adb('shell','am','start','-n',pkg+'/radio.android.Player');
  const socket=await until(()=>adb('shell','cat','/proc/net/unix').match(/@(webview_devtools_remote_\d+)/)?.[1]);
  adb('forward','tcp:9222','localabstract:'+socket);
  const target=await until(async()=>(await (await fetch('http://127.0.0.1:9222/json/list')).json()).find(p=>p.url.includes('index.html')));
  const ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let id=0;
  const page={evaluate(fn){
    return new Promise((resolve,reject)=>{
      const request=++id;
      function response(event){
        const reply=JSON.parse(event.data);
        if(reply.id!==request)return;
        ws.removeEventListener('message',response);
        if(reply.error||reply.result?.exceptionDetails)reject(Error(JSON.stringify(reply)));
        else resolve(reply.result.result.value);
      }
      ws.addEventListener('message',response);
      ws.send(JSON.stringify({id:request,method:'Runtime.evaluate',params:{expression:'('+fn.toString()+')()',returnByValue:true}}));
    });
  }};
  try{
    await until(()=>page.evaluate(()=>typeof startBook==='function' && typeof book!=='undefined' && !!book && document.getElementById('play')?.disabled===false));
    await page.evaluate(()=>{
      startBook();view(true);
      $('text').value=Array.from({length:18},(_,i)=>'Passage '+i+'. The river is quiet today.').join('\n\n');
      $('text').oninput();view(false);void read();
    });
    const foreground=()=>adb('shell','dumpsys','activity','services',pkg).includes('isForeground=true');
    await until(foreground);
    adb('shell','input','keyevent','KEYCODE_HOME');
    adb('shell','input','keyevent','KEYCODE_SLEEP');
    await until(()=>page.evaluate(()=>document.hidden),15000);
    // A completed recording, while the Activity is still hidden, proves the
    // actual local neural worker advanced beyond the original screen.
    await until(()=>page.evaluate(()=>{
      if($('status').textContent.startsWith('Narration unavailable'))throw Error($('status').textContent);
      return document.hidden && !generating && !!url;
    }),600000);
    await until(()=>!foreground());
    assert.ok(await page.evaluate(()=>audio.duration>1));
    console.log('Verified real chapter preparation and service cleanup with Android locked.');
  }finally{ws.close();}
})().catch(e=>{console.error(e);process.exit(1);});
