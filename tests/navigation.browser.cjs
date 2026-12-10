const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.SR_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'../reader');
const policy=require('node:fs').readFileSync(path.join(root,'security-policy.txt'),'utf8').trim();
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.mjs':'text/javascript'};
async function serve(req,res){
 try{const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(root+path.sep))throw Error('path');
 const bytes=await fs.readFile(file);res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','content-security-policy':policy,'x-content-type-options':'nosniff','referrer-policy':'no-referrer'});res.end(bytes);
 }catch{res.writeHead(404);res.end('Not found');}
}
test('real reader navigation, local library and persistence on desktop, tablet and mobile',async()=>{
 const server=http.createServer(serve);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true});const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const viewport of [{width:1440,height:900},{width:960,height:720},{width:800,height:1100},{width:390,height:844}]){
   const context=await browser.newContext({viewport}),page=await context.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/');await page.waitForFunction(()=>window.srLibraryReady===true);
   const go=async route=>{await page.locator('[data-sr-route="'+route+'"]').click();await page.waitForFunction(r=>document.getElementById('sr-main').dataset.srCurrent===r,route);assert.equal(await page.locator('[data-sr-route="'+route+'"]').getAttribute('aria-current'),'page');};
   const visible=async selector=>assert.ok(await page.locator(selector).isVisible(),selector+' should be visible');
   const hidden=async selector=>assert.ok(!(await page.locator(selector).isVisible()),selector+' should be hidden');
   const waitSaved=async()=>{try{await page.waitForFunction(()=>document.getElementById('save').textContent==='Saved on this device',{},{timeout:10000});}catch(e){const state=await page.evaluate(()=>({status:document.getElementById('save').textContent,writes:writes.size,failures:failures.size,metadataWrites,failedMetadata:failedMetadata.size}));throw Error('Save state: '+JSON.stringify(state)+'; page errors: '+JSON.stringify(errors),{cause:e});}};
   await visible('.hero');
   if(viewport.width>=896){const boxes=await page.evaluate(()=>{const n=document.getElementById('sr-nav').getBoundingClientRect(),c=document.querySelector('.sr-content').getBoundingClientRect();return {navRight:n.right,contentLeft:c.left,gap:getComputedStyle(document.querySelector('.sr-content')).gap};});assert.ok(boxes.contentLeft-boxes.navRight>=20);assert.equal(boxes.gap,'24px');}
   else assert.equal(await page.locator('.sr-content').evaluate(el=>getComputedStyle(el).display),'contents');
   await go('library');await visible('#books');await hidden('.hero');
   await page.locator('#newBook').click();await visible('#edit');await page.locator('#title').fill('Café story');await page.locator('#text').fill('First chapter text.');
   await waitSaved();
   const saved=await page.evaluate(async()=>({title:(await result(db.transaction('books').objectStore('books').get(book.id))).title,text:chapterContent(await result(db.transaction('texts').objectStore('texts').get(chapter.id))).text}));
   assert.deepEqual(saved,{title:'Café story',text:'First chapter text.'});
   await go('discover');await page.locator('#sr-discover-query').fill('cafe');assert.equal(await page.locator('#sr-discover-results article').count(),1);
   await page.locator('#sr-discover-results article button').filter({hasText:'Edit'}).click();await visible('#edit');assert.equal(await page.locator('#text').inputValue(),'First chapter text.');
   await go('voices');await visible('#sr-voice-cards');assert.equal(await page.locator('[data-sr-voice-preview]').count(),6);assert.equal(await page.locator('[data-sr-use-voice="af_heart"]').isDisabled(),true);
   await page.locator('[data-sr-use-voice="bm_george"]').click();assert.equal(await page.locator('[data-sr-use-voice="bm_george"]').getAttribute('aria-pressed'),'true');
   await waitSaved();
   await go('listen');await visible('#listen');await hidden('#edit');
   await go('settings');await visible('#prefs');await visible('#sr-credits');await page.locator('#sr-credits summary').click();assert.ok(await page.locator('#sr-credits a[href="https://github.com/hexgrad/kokoro"]').isVisible());assert.ok(await page.locator('#sr-credits a[href="https://github.com/mozilla/pdf.js"]').isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'credits should fit viewport');await go('account');await visible('[data-sr-screen="account"]');
   await go('help');await visible('#guide');await page.locator('#sr-route-back').click();await visible('[data-sr-screen="account"]');
   await go('home');await page.locator('#sr-home-import').click();await visible('#sr-import-file');
   await page.locator('#sr-import-file').setInputFiles({name:'Test import.txt',mimeType:'text/plain',buffer:Buffer.from('Chapter 1\nImported text.\nChapter 2\nSecond section.')});
   await page.locator('#sr-import-confirm').waitFor({state:'visible'});
   await page.evaluate(()=>{window.releaseTestLibrary=beginLibraryOperation('test operation');});
   assert.equal(await page.evaluate(()=>readyForUpdate()),false);
   await page.locator('#sr-import-confirm').click();assert.match(await page.locator('#sr-import-status').textContent(),/Another library operation/);
   await page.evaluate(()=>window.releaseTestLibrary());
   await page.locator('#sr-import-confirm').click();await page.locator('#edit').waitFor({state:'visible'});
   assert.equal(await page.locator('#text').inputValue(),'Imported text.');assert.equal(await page.locator('#editChapters option').count(),2);
   await page.evaluate(()=>{if(libraryBusy())throw Error('Import lock not released');});
   await go('library');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'layout should not overflow horizontally');
   await page.reload();await page.waitForFunction(()=>window.srLibraryReady===true);await go('library');
   await page.locator('#books').selectOption({label:'Café story'});
   await page.locator('#sr-open-story-edit').click();await visible('#edit');assert.equal(await page.locator('#text').inputValue(),'First chapter text.');assert.equal(await page.locator('#voice').inputValue(),'bm_george');
   assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('reader security policy blocks injected scripts and unapproved connections',async()=>{
 const server=http.createServer(serve);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  const response=await page.goto('http://127.0.0.1:'+server.address().port+'/');
  assert.equal(response.headers()['content-security-policy'],policy);
  await page.waitForFunction(()=>window.srLibraryReady===true);
  const blocked=await page.evaluate(async()=>{
    const violations=[];
    document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
    const script=document.createElement('script');script.textContent='window.injected=true';document.body.append(script);
    try{await fetch('https://example.invalid/unapproved');}catch{}
    await new Promise(r=>setTimeout(r,100));
    return {injected:window.injected===true,violations};
  });
  assert.equal(blocked.injected,false);assert.ok(blocked.violations.includes('script-src-elem'));assert.ok(blocked.violations.includes('connect-src'));
  assert.equal(await page.evaluate(async()=>{const url=URL.createObjectURL(new Blob(['local audio fixture']));try{return await (await fetch(url)).text();}finally{URL.revokeObjectURL(url);}}),'local audio fixture');
  await page.route('https://uguxkbjscjnsfuyzlbwh.supabase.co/**',route=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},body:'ok'}));
  assert.equal(await page.evaluate(async()=>await (await fetch('https://uguxkbjscjnsfuyzlbwh.supabase.co/auth/v1/health')).text()),'ok');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('hostile backup cover is rejected and previously stored unsafe covers do not render',async()=>{
 // Deliberately omit CSP here: the data validation must protect even the old browser edition.
 const server=http.createServer(async(req,res)=>{
  try{const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+path.sep))throw Error('path');
  res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream'});res.end(await fs.readFile(file));}catch{res.end();}
 });
 // The desktop backup UI is enabled only on its stable loopback origin.
 await new Promise((resolve,reject)=>server.once('error',reject).listen(37941,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();let requests=0;
  await page.route('https://tracker.example.invalid/**',route=>{requests++;return route.abort();});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.srLibraryReady===true);
  const bad='data:image/png;base64,AA==),url(https://tracker.example.invalid/opened';
  const good='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFioAAAAASUVORK5CYII=';
  const make=image=>({format:'story-radio-1',library:[{id:'security-fixture-book',title:'Security fixture',image,chapters:[{id:'security-fixture-chapter',title:'Chapter 1'}]}],texts:{'security-fixture-chapter':'Local test'}});
  await page.locator('[data-sr-route="settings"]').click();
  await page.locator('#transfer summary').click();
  const choose=async image=>page.locator('#importShelf').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(make(image)))});
  await choose(bad);await page.waitForFunction(()=>document.getElementById('transferStatus').textContent.includes('Invalid Story Radio backup'));
  assert.equal(await page.locator('#backupReview').isVisible(),false);
  await choose(good);await page.locator('#backupReview').waitFor({state:'visible'});
  await page.locator('#cancelRestore').click();
  const results=await page.evaluate(({bad,good})=>{book.image=bad;lastPlayed=null;cover();const unsafe=document.getElementById('cover').style.backgroundImage;
    book.image=good;cover();const safe=document.getElementById('cover').style.backgroundImage;
    return {unsafe,safe,invalid:[bad,'data:image/svg+xml;base64,AAAA','data:image/png;base64,A===','data:image/png;base64,AAAA\\n',42,'data:image/png;base64,'+'A'.repeat(8*1024*1024)].map(validStoryCover)};},{bad,good});
  assert.equal(results.unsafe,'');assert.match(results.safe,/^url\("data:image\/png;base64,/);assert.deepEqual(results.invalid,[false,false,false,false,false,false]);
  await page.locator('[data-sr-route="home"]').click();await page.waitForTimeout(150);assert.equal(requests,0);
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});

test('late Windows bridge enables sign-in only when both functions exist',async()=>{
 const server=http.createServer(serve);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.waitForFunction(()=>window.srLibraryReady);
  const button=page.locator('#sr-account-google');
  assert.ok(await button.isDisabled());
  await page.evaluate(()=>{
    document.getElementById('sr-account-password').value='test-only';
    window.srWindowsAuthOpen=()=>false;
    window.dispatchEvent(new Event('sr-windows-bridge-ready'));
  });
  assert.ok(await button.isDisabled());
  await page.evaluate(()=>{
    window.srWindowsAuthCancel=()=>true;
    window.dispatchEvent(new Event('sr-windows-bridge-ready'));
  });
  assert.ok(await button.isEnabled());
  assert.equal(await page.locator('#sr-account-password').inputValue(),'test-only');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
