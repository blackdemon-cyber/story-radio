const {app,BrowserWindow,Menu,dialog,shell,ipcMain}=require('electron');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const origin='http://127.0.0.1:37941';
const repo='blackdemon-cyber/story-radio';
const verify=process.argv.includes('--verify-reader');
let server,win,checking=false,authDeadline=0,verified=false;
const authProject='https://uguxkbjscjnsfuyzlbwh.supabase.co';
const authReturn=origin+'/auth-return';
async function openInstaller(file){
  if(process.platform==='linux'){
    // Some Linux desktops associate .deb files with an archive viewer.
    const candidates=[
      ['/usr/bin/gdebi-gtk',[file]],
      ['/usr/bin/plasma-discover',['--local-filename',file]],
      ['/usr/bin/gnome-software',['--local-filename='+file]]
    ];
    for(const [program,args] of candidates){
      try{await fs.promises.access(program,fs.constants.X_OK);}catch{continue;}
      await new Promise((ok,no)=>{
        const child=require('node:child_process').spawn(program,args,{detached:true,stdio:'ignore'});
        child.once('error',no);child.once('spawn',()=>{child.unref();ok();});
      });
      return;
    }
  }
  const error=await shell.openPath(file);
  if(error)throw Error(error);
}
async function checkUpdate(){
  if(checking)return;
  checking=true;
  let temporary;
  try{
    const response=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('Could not check releases.');
    const release=await response.json();
    const version=release.tag_name.replace(/^v/,'');
    if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Unrecognised release version.');
    const diff=version.split('.').map((n,i)=>Number(n)-Number(app.getVersion().split('.')[i]));
    if((diff.find(Boolean)||0)<=0){await dialog.showMessageBox(win,{message:'You have the latest version.'});return;}
    const name=process.platform==='linux'?'Story-Radio-Linux-x64.deb':'Story-Radio-macOS-'+process.arch+'.pkg';
    const asset=release.assets.find(a=>a.name===name);
    const url='https://github.com/'+repo+'/releases/download/'+release.tag_name+'/'+name;
    if(asset?.browser_download_url!==url||!/^sha256:[a-f0-9]{64}$/.test(asset.digest))throw Error('No verifiable installer found.');
    if((await dialog.showMessageBox(win,{message:'Download Story Radio '+version+'?',buttons:['Download','Cancel'],cancelId:1})).response!==0)return;
    const folder=path.join(app.getPath('downloads'),'Story Radio');
    await fs.promises.mkdir(folder,{recursive:true});
    temporary=path.join(folder,randomUUID()+'.part');
    const download=await fetch(url,{signal:AbortSignal.timeout(600000)});
    if(!download.ok)throw Error('Installer download failed.');
    const hash=createHash('sha256');
    await pipeline(download.body,async function*(chunks){for await(const chunk of chunks){hash.update(chunk);yield chunk;}},fs.createWriteStream(temporary,{flags:'wx',mode:0o600}));
    if('sha256:'+hash.digest('hex')!==asset.digest||(await fs.promises.stat(temporary)).size!==asset.size)throw Error('Installer checksum mismatch.');
    const dest=path.join(folder,name);
    await fs.promises.rename(temporary,dest);temporary=null;
    if((await dialog.showMessageBox(win,{message:'Close Story Radio and update?',detail:'Chapter preparation will stop. Follow the system installer, then open Story Radio from your usual app icon.',buttons:['Close and update','Later'],cancelId:1})).response===0){
      if(!await win.webContents.executeJavaScript('readyForUpdate()'))throw Error('Your bookshelf still has unsaved changes. Finish saving, then try again.');
      await openInstaller(dest);
      app.quit();
    }
  }catch(e){dialog.showErrorBox('Story Radio update',e.message);}
  finally{if(temporary)await fs.promises.rm(temporary,{force:true});checking=false;}
}
async function launch(){
  const root=path.join(process.resourcesPath,'reader');
  const securityPolicy=fs.readFileSync(path.join(root,'security-policy.txt'),'utf8').trim();
  if(!securityPolicy)throw Error('Missing reader security policy');
  const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.wasm':'application/wasm','.txt':'text/plain; charset=utf-8'};
  server=http.createServer((req,res)=>{
    const pathOnly=req.url.split('?')[0];
    if(pathOnly==='/auth-return'){
      res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
      if(req.method!=='GET'||req.headers.host!=='127.0.0.1:37941'||!authDeadline||Date.now()>=authDeadline||!win||win.isDestroyed()||req.url.length>4096||(req.headers['sec-fetch-dest']&&req.headers['sec-fetch-dest']!=='document')){res.writeHead(400).end('No active Story Radio sign-in.');return;}
      const callback=new URL(req.url,origin);
      if(callback.origin!==origin||callback.pathname!=='/auth-return'||callback.searchParams.has('access_token')||callback.searchParams.has('refresh_token')||callback.hash||new Set(callback.searchParams.keys()).size!==[...callback.searchParams.keys()].length||(callback.searchParams.get('code')||'').length>2048||(!callback.searchParams.get('code')&&!callback.searchParams.has('error')&&!callback.searchParams.has('error_code'))){res.writeHead(400).end('Invalid authentication response.');return;}
      authDeadline=0;
      const payload=JSON.stringify(callback.href);
      if(new URL(win.webContents.getURL()).origin!==origin){res.writeHead(400).end('Story Radio is not ready.');return;}
      win.webContents.executeJavaScript("window.dispatchEvent(new CustomEvent('sr-google-return',{detail:"+payload+"}))").catch(()=>{});
      win.show();win.focus();res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'}).end('Return to Story Radio to finish signing in.');return;
    }
    const file=pathOnly==='/'?'/index.html':pathOnly;
    if(req.headers.host!=='127.0.0.1:37941'||req.method!=='GET'||!/^\/[a-zA-Z0-9_.\/-]+$/.test(file)||file.includes('..')){res.writeHead(404).end();return;}
    res.setHeader('Content-Security-Policy',securityPolicy);
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy','same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
    const stream=fs.createReadStream(path.join(root,file));
    stream.on('open',()=>{res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');stream.pipe(res);});
    stream.on('error',()=>{if(!res.headersSent)res.writeHead(404);res.end();});
    res.on('close',()=>stream.destroy());
  });
  await new Promise((ok,no)=>server.once('error',no).listen(37941,'127.0.0.1',ok));
  win=new BrowserWindow({width:1280,height:880,title:'Story Radio',webPreferences:{backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'auth-preload.cjs')}});
  const report='https://github.com/'+repo+'/issues';
  const creditUrls=new Set(["https://github.com/hexgrad/kokoro","https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX","https://www.npmjs.com/package/kokoro-js","https://github.com/huggingface/transformers.js","https://github.com/microsoft/onnxruntime","https://github.com/espeak-ng/espeak-ng","https://github.com/xenova/phonemizer.js","https://github.com/k2-fsa/sherpa-onnx","https://github.com/coqui-ai/TTS","https://github.com/idiap/coqui-ai-TTS","https://github.com/eclipse-platform/eclipse.platform.swt","https://github.com/stleary/JSON-java","https://adoptium.net/","https://developer.android.com/jetpack/androidx","https://github.com/electron/electron","https://www.chromium.org/","https://github.com/mozilla/pdf.js","https://github.com/Hopding/pdf-lib","https://github.com/supabase/supabase-js"]);
  function link(url){if(url===report||url.startsWith(report+'/')||creditUrls.has(url))void shell.openExternal(url);}
  function requireReader(event){
    if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||new URL(event.senderFrame.url).origin!==origin)throw Error('Invalid sender');
  }
  win.webContents.session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  win.webContents.session.setPermissionCheckHandler(()=>false);
  ipcMain.handle('sr-auth-cancel',event=>{requireReader(event);authDeadline=0;});
  ipcMain.handle('sr-auth-open',async(event,url)=>{
    requireReader(event);
    if(typeof url!=='string'||url.length>4096)throw Error('Invalid authentication destination');
    const u=new URL(url);
    if(u.origin!==authProject||u.pathname!=='/auth/v1/authorize'||u.username||u.password||u.hash||new Set(u.searchParams.keys()).size!==[...u.searchParams.keys()].length||u.searchParams.get('provider')!=='google'||u.searchParams.get('redirect_to')!==authReturn||u.searchParams.get('code_challenge_method')?.toLowerCase()!=='s256'||!/^[A-Za-z0-9_-]{43}$/.test(u.searchParams.get('code_challenge')||''))throw Error('Invalid authentication destination');
    authDeadline=Date.now()+600000;
    try{await shell.openExternal(u.href);}catch(e){authDeadline=0;throw e;}
  });
  win.webContents.setWindowOpenHandler(({url})=>{link(url);return {action:'deny'};});
  win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!==origin){e.preventDefault();link(url);}});
  Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Story Radio',submenu:[{label:'Check for updates',click:checkUpdate},{label:'Open previous browser bookshelf',click:()=>shell.openExternal(origin)},{role:'quit'}]},{role:'editMenu'},{role:'viewMenu',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]}]));
  await win.loadURL(origin);
  if(verify){
    const timeout=setTimeout(()=>app.exit(1),180000);
    await win.webContents.executeJavaScript(`(async()=>{
      while(document.getElementById('play').disabled)await new Promise(r=>setTimeout(r,100));
      if(!window.StoryRadioDesktopAuth||document.getElementById('sr-account-google')?.disabled!==false)throw Error('Google sign-in bridge unavailable');
      let rejected=false;try{await window.StoryRadioDesktopAuth.open('https://example.invalid/');}catch{rejected=true;}
      if(!rejected)throw Error('Unsafe authentication bridge');
      await window.StoryRadioDesktopAuth.cancel();
      const pdf=await buildStoryExport({title:'Security fixture',chapters:[{title:'Test',text:'Offline PDF verification.'}]},'pdf');
      const imported=await importPdf(pdf.bytes);
      if(!imported.chapters.some(c=>c.text.includes('Offline PDF verification.')))throw Error('PDF round trip failed under security policy');
      const worker=new Worker('voice-worker.js',{type:'module'});
      return new Promise((ok,no)=>{worker.onmessage=e=>{worker.terminate();if(e.data.samples?.length>100)ok(true);else no(Error(e.data.error));};
      worker.onerror=e=>no(Error(e.message));worker.postMessage({voice:'af_heart',text:'Welcome home.'});});
    })()`);
    clearTimeout(timeout);verified=true;console.log('Verified offline speech in packaged app.');app.quit();
  }
}
app.on('window-all-closed',()=>{if(verify&&!verified)app.exit(1);else app.quit();});
app.on('before-quit',e=>{if(verify&&!verified){e.preventDefault();app.exit(1);}});
app.on('will-quit',()=>server?.close());
if(!app.requestSingleInstanceLock()){if(verify)app.exit(1);else app.quit();}
else{app.on('second-instance',()=>win?.focus());app.whenReady().then(launch).catch(e=>{console.error(e);if(!verify)dialog.showErrorBox('Story Radio',e.message);app.exit(1);});}
