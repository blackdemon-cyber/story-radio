const {app,BrowserWindow,Menu,dialog,shell}=require('electron');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const origin='http://127.0.0.1:37941';
const repo='blackdemon-cyber/story-radio';
const verify=process.argv.includes('--verify-reader');
let server,win,checking=false;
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
  const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.wasm':'application/wasm','.txt':'text/plain; charset=utf-8'};
  server=http.createServer((req,res)=>{
    const pathOnly=req.url.split('?')[0];
    const file=pathOnly==='/'?'/index.html':pathOnly;
    if(req.headers.host!=='127.0.0.1:37941'||req.method!=='GET'||!/^\/[a-zA-Z0-9_.\/-]+$/.test(file)||file.includes('..')){res.writeHead(404).end();return;}
    res.setHeader('Cross-Origin-Opener-Policy','same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
    const stream=fs.createReadStream(path.join(root,file));
    stream.on('open',()=>{res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');stream.pipe(res);});
    stream.on('error',()=>{if(!res.headersSent)res.writeHead(404);res.end();});
    res.on('close',()=>stream.destroy());
  });
  await new Promise((ok,no)=>server.once('error',no).listen(37941,'127.0.0.1',ok));
  win=new BrowserWindow({width:820,height:800,title:'Story Radio',webPreferences:{backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});
  const report='https://github.com/'+repo+'/issues';
  function link(url){if(url===report||url.startsWith(report+'/'))void shell.openExternal(url);}
  win.webContents.setWindowOpenHandler(({url})=>{link(url);return {action:'deny'};});
  win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!==origin){e.preventDefault();link(url);}});
  Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Story Radio',submenu:[{label:'Check for updates',click:checkUpdate},{label:'Open previous browser bookshelf',click:()=>shell.openExternal(origin)},{role:'quit'}]},{role:'editMenu'},{role:'viewMenu',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]}]));
  await win.loadURL(origin);
  if(verify){
    const timeout=setTimeout(()=>app.exit(1),180000);
    await win.webContents.executeJavaScript(`(async()=>{
      while(document.getElementById('play').disabled)await new Promise(r=>setTimeout(r,100));
      const worker=new Worker('voice-worker.js',{type:'module'});
      return new Promise((ok,no)=>{worker.onmessage=e=>{worker.terminate();if(e.data.samples?.length>100)ok(true);else no(Error(e.data.error));};
      worker.onerror=e=>no(Error(e.message));worker.postMessage({voice:'af_heart',text:'Welcome home.'});});
    })()`);
    clearTimeout(timeout);console.log('Verified offline speech in packaged app.');app.quit();
  }
}
app.on('window-all-closed',()=>app.quit());
app.on('will-quit',()=>server?.close());
if(!app.requestSingleInstanceLock())app.quit();
else{app.on('second-instance',()=>win?.focus());app.whenReady().then(launch).catch(e=>{console.error(e);if(!verify)dialog.showErrorBox('Story Radio',e.message);app.exit(1);});}
