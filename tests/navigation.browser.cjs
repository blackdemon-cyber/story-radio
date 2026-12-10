const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require(process.env.SR_PLAYWRIGHT||'playwright');
const screenshotDir=process.env.SR_UI_SCREENSHOTS;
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
  for(const viewport of [{width:1440,height:900},{width:960,height:720},{width:800,height:1100},{width:390,height:844},{width:320,height:720}]){
   const context=await browser.newContext({viewport}),page=await context.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/');await page.waitForFunction(()=>window.srLibraryReady===true);
   const go=async route=>{const target=page.locator('[data-sr-route="'+route+'"]');if(!(await target.isVisible()))await page.locator('#sr-more-toggle').click();await target.click();await page.waitForFunction(r=>document.getElementById('sr-main').dataset.srCurrent===r,route);assert.equal(await page.locator('[data-sr-route="'+route+'"]').getAttribute('aria-current'),'page');};
   const visible=async selector=>assert.ok(await page.locator(selector).isVisible(),selector+' should be visible');
   const hidden=async selector=>assert.ok(!(await page.locator(selector).isVisible()),selector+' should be hidden');
   const waitSaved=async()=>{try{await page.waitForFunction(()=>document.getElementById('save').textContent==='Saved on this device',{},{timeout:10000});}catch(e){const state=await page.evaluate(()=>({status:document.getElementById('save').textContent,writes:writes.size,failures:failures.size,metadataWrites,failedMetadata:failedMetadata.size}));throw Error('Save state: '+JSON.stringify(state)+'; page errors: '+JSON.stringify(errors),{cause:e});}};
   const screenshot=async(name)=>{if(screenshotDir){await fs.mkdir(screenshotDir,{recursive:true});await page.screenshot({path:path.join(screenshotDir,viewport.width+'-'+name+'.png'),fullPage:true,animations:'disabled'});}};
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'sr-skip-link');await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.id),'sr-page-title');
   assert.deepEqual(await page.locator('body').evaluate(el=>{const s=getComputedStyle(el);return ['--paper','--card','--wash','--soft','--accent','--ink'].map(k=>s.getPropertyValue(k).trim().toLowerCase());}),['#fcfaff','#ffffff','#eae0fa','#f4eefc','#6440ad','#241b36']);
   await visible('.hero');assert.equal(await page.locator('#sr-home-new span').evaluate(el=>getComputedStyle(el).color),await page.locator('#sr-home-new').evaluate(el=>getComputedStyle(el).color));await screenshot('home-light');await visible('.sr-home-grid');assert.equal(await page.locator('.sr-home-card').count(),4);await visible('#sr-home-shelf-list');
   if(viewport.width<=640){
    await visible('#sr-more-toggle');await hidden('[data-sr-route="settings"]');
    const bounds=await page.locator('#sr-nav').boundingBox();assert.ok(bounds.height<110 && bounds.y>viewport.height-120,'compact bottom navigation');
    const hero=await page.locator('.hero').boundingBox();assert.ok(hero.y<200,'home content starts near top');
    await page.locator('#sr-more-toggle').click();await visible('[data-sr-route="settings"]');
    await page.keyboard.press('Escape');await hidden('[data-sr-route="settings"]');
   }else await hidden('#sr-more-toggle');
   if(viewport.width>=896){const boxes=await page.evaluate(()=>{const n=document.getElementById('sr-nav').getBoundingClientRect(),c=document.querySelector('.sr-content').getBoundingClientRect();return {navRight:n.right,contentLeft:c.left,gap:getComputedStyle(document.querySelector('.sr-content')).gap};});assert.ok(boxes.contentLeft-boxes.navRight>=20);assert.equal(boxes.gap,'24px');}
   else assert.equal(await page.locator('.sr-content').evaluate(el=>getComputedStyle(el).display),'contents');
   await go('library');await visible('#books');await hidden('.hero');
   await page.locator('#newBook').click();await visible('#edit');await page.locator('#title').fill('Café story');await page.locator('#text').fill('First chapter text.');
   await waitSaved();
   await visible('.sr-studio-page');await hidden('.views');assert.equal(await page.locator('#sr-studio-focus').evaluate(el=>el.parentElement.className),'sr-studio-editor-bar');assert.equal(await page.locator('.sr-studio-layout').evaluate(el=>el.firstElementChild.className),viewport.width<896?'sr-studio-editor':'sr-studio-left');if(viewport.width>=1200){const geometry=await page.evaluate(()=>{const el=document.querySelector('.sr-studio-layout'),r=el.getBoundingClientRect(),editor=el.querySelector('.sr-studio-editor').getBoundingClientRect();return {ratio:editor.width/r.width,top:r.top,nav:document.getElementById('sr-nav').getBoundingClientRect().bottom};});assert.ok(geometry.ratio>=.55,'manuscript should dominate desktop');assert.ok(geometry.top<180&&geometry.top-geometry.nav<40,'writing workspace should start near top');}
   await screenshot('writing-light');assert.equal(await page.locator('#sr-studio-chapters button').count(),1);
   await page.locator('#sr-studio-goal').fill('10');await page.locator('#sr-studio-goal').press('Tab');assert.equal(await page.locator('#sr-studio-progress').getAttribute('max'),'10');assert.equal(await page.locator('#sr-studio-progress').getAttribute('value'),'3');
   await page.locator('#sr-studio-font').selectOption('mono');assert.equal(await page.locator('#text').getAttribute('data-editor-font'),'mono');
   await page.locator('#sr-studio-focus').click();await hidden('.sr-studio-left');await hidden('.sr-studio-right');await page.keyboard.press('Escape');await visible('.sr-studio-left');await visible('.sr-studio-right');
   assert.equal(await page.locator('#text').inputValue(),'First chapter text.');
   const saved=await page.evaluate(async()=>({title:(await result(db.transaction('books').objectStore('books').get(book.id))).title,text:chapterContent(await result(db.transaction('texts').objectStore('texts').get(chapter.id))).text}));
   assert.deepEqual(saved,{title:'Café story',text:'First chapter text.'});
   await go('library');await page.locator('#sr-shelf-search').fill('cafe');assert.equal(await page.locator('.sr-shelf-card').count(),1);await page.locator('#sr-shelf-list').click();assert.equal(await page.locator('#sr-shelf-cards').getAttribute('data-layout'),'list');await page.locator('#sr-shelf-search').fill('no such title');assert.equal(await page.locator('.sr-shelf-card').count(),0);await page.locator('#sr-shelf-search').fill('');await page.locator('#sr-shelf-sort').selectOption('az');assert.equal(await page.locator('.sr-shelf-card h3').first().textContent(),'Café story');await page.getByRole('button',{name:'Edit Café story',exact:true}).click();await visible('#edit');assert.equal(await page.locator('#text').inputValue(),'First chapter text.');await go('discover');await page.locator('#sr-discover-query').fill('cafe');assert.equal(await page.locator('#sr-discover-results article').count(),1);
   await page.locator('#sr-discover-results article button').filter({hasText:'Edit'}).click();await visible('#edit');assert.equal(await page.locator('#text').inputValue(),'First chapter text.');
   await go('voices');await visible('#sr-voice-cards');assert.equal(await page.locator('[data-sr-voice-preview]').count(),6);assert.equal(await page.locator('[data-sr-use-voice="af_heart"]').isDisabled(),true);
   await page.locator('#sr-voice-language').selectOption('en-GB');assert.equal(await page.locator('.sr-voice-card:visible').count(),2);await page.locator('#sr-voice-gender').selectOption('male');assert.equal(await page.locator('.sr-voice-card:visible').count(),1);assert.equal(await page.getByRole('button',{name:'Add George to favourites',exact:true}).textContent(),'☆');await page.getByRole('button',{name:'Add George to favourites',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Remove George from favourites',exact:true}).textContent(),'★');await page.locator('#sr-voice-favourites').check();assert.equal(await page.locator('.sr-voice-card:visible').count(),1);await page.locator('#sr-voice-language').selectOption('');await page.locator('#sr-voice-gender').selectOption('');await page.locator('#sr-voice-favourites').uncheck();await page.locator('#sr-voice-search').fill('no such voice');await visible('#sr-voice-empty');await page.locator('#sr-voice-search').fill('');await screenshot('voices-light');
   await page.locator('[data-sr-use-voice="bm_george"]').click();assert.equal(await page.locator('[data-sr-use-voice="bm_george"]').getAttribute('aria-pressed'),'true');
   await waitSaved();
   await go('listen');await visible('#listen');await hidden('#edit');await hidden('.views');assert.equal(await page.locator('#sr-player-title').textContent(),'Café story');assert.match(await page.locator('#sr-player-chapter').textContent(),/Chapter 1/);assert.match(await page.locator('#sr-player-narrator').textContent(),/George/);await screenshot('player-light');await visible('#audio');await visible('#back');await visible('#play');await visible('#next');assert.equal(await page.locator('#sr-player-chapter').textContent(),'Chapter 1');assert.equal(await page.locator('#play').getAttribute('data-sr-play-state'),'play');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'player should fit viewport');
   await go('settings');await visible('#prefs');await page.locator('[data-sr-settings-target="sr-assistant"]').click();await visible('.sr-provider-grid');await page.locator('#sr-reduce-motion').check();assert.equal(await page.locator('body').getAttribute('data-sr-reduce-motion'),'');await page.locator('#sr-theme').selectOption('dark');assert.equal(await page.locator('body').getAttribute('data-sr-theme'),'dark');assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).getPropertyValue('--paper').trim()),'#18131f');await page.locator('#contrast').check();assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).getPropertyValue('--paper').trim()),'#fff');await page.locator('#contrast').uncheck();await screenshot('settings-dark');await go('listen');await screenshot('player-dark');await go('voices');await screenshot('voices-dark');await go('write');await screenshot('writing-dark');await go('settings');await visible('#sr-credits');await page.locator('#sr-credits summary').click();assert.ok(await page.locator('#sr-credits a[href="https://github.com/hexgrad/kokoro"]').isVisible());assert.ok(await page.locator('#sr-credits a[href="https://github.com/mozilla/pdf.js"]').isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'credits should fit viewport');await go('account');await visible('[data-sr-screen="account"]');
   await go('help');await visible('#guide');await page.locator('#sr-route-back').click();await visible('[data-sr-screen="account"]');
   await go('home');assert.match(await page.locator('#sr-home-shelf-count').textContent(),/stories on this device/);await page.getByRole('button',{name:'Open Café story in Writing Studio',exact:true}).click();await visible('#edit');assert.equal(await page.locator('#text').inputValue(),'First chapter text.');await go('home');await page.locator('#sr-home-import').click();await visible('#sr-import-file');
   await page.locator('#sr-import-file').setInputFiles({name:'Test import.txt',mimeType:'text/plain',buffer:Buffer.from('Chapter 1\nImported text.\nChapter 2\nSecond section.')});
   await page.locator('#sr-import-confirm').waitFor({state:'visible'});
   await page.evaluate(()=>{window.releaseTestLibrary=beginLibraryOperation('test operation');});
   assert.equal(await page.evaluate(()=>readyForUpdate()),false);
   await page.locator('#sr-import-confirm').click();assert.match(await page.locator('#sr-import-status').textContent(),/Another library operation/);
   await page.evaluate(()=>window.releaseTestLibrary());
   await page.locator('#sr-import-confirm').click();await page.locator('#edit').waitFor({state:'visible'});
   assert.equal(await page.locator('#text').inputValue(),'Imported text.');assert.equal(await page.locator('#editChapters option').count(),2);assert.equal(await page.locator('#sr-studio-chapters button').count(),2);await page.locator('#sr-studio-chapters button').nth(1).click();await page.waitForFunction(()=>document.getElementById('text').value==='Second section.');await page.locator('#sr-studio-chapters button').first().click();await page.waitForFunction(()=>document.getElementById('text').value==='Imported text.');
   await page.evaluate(()=>{if(libraryBusy())throw Error('Import lock not released');});
   await go('library');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'layout should not overflow horizontally');
   await page.reload();await page.waitForFunction(()=>window.srLibraryReady===true);assert.equal(await page.locator('body').getAttribute('data-sr-theme'),'dark');assert.equal(await page.locator('body').getAttribute('data-sr-reduce-motion'),'');await go('voices');assert.equal(await page.getByRole('button',{name:'Remove George from favourites',exact:true}).getAttribute('aria-pressed'),'true');await go('settings');await page.emulateMedia({colorScheme:'light'});await page.locator('#sr-theme').selectOption('system');assert.equal(await page.locator('body').getAttribute('data-sr-theme'),'light');await go('library');
   assert.equal(await page.locator('#sr-shelf-cards').getAttribute('data-layout'),'list');await page.locator('#sr-shelf-grid').click();assert.equal(await page.locator('#sr-shelf-cards').getAttribute('data-layout'),'grid');await page.locator('#books').selectOption({label:'Café story'});
   await page.locator('#sr-open-story-edit').click();await visible('#edit');assert.equal(await page.locator('#text').inputValue(),'First chapter text.');assert.equal(await page.locator('#voice').inputValue(),'bm_george');assert.equal(await page.locator('#text').getAttribute('data-editor-font'),'mono');assert.equal(await page.locator('#sr-studio-goal').inputValue(),'10');
   if(screenshotDir&&viewport.width===1440){
     await page.locator('#title').fill('The Lantern Archive');await page.locator('#heading').fill('Chapter 1: The Last Lantern');
     await page.locator('#sr-studio-font').selectOption('sans');await page.locator('#sr-studio-goal').fill('2000');await page.locator('#sr-studio-goal').press('Tab');
     await page.locator('#text').fill([
      'The last lantern in the city burned above the eastern gate. Beneath it, Mara waited with a folded map and a letter that had travelled farther than she ever had.',
      'The streets were quiet except for the distant sound of rain. A door opened across the square, and a stranger stepped into the light. He carried a small wooden box wrapped in blue cloth.',
      '“You came,” Mara said. She had expected to wait until dawn. The stranger smiled, placed the box on the stone wall, and looked towards the river.',
      'Inside the box was a key, no larger than her thumb. It was warm despite the cold evening. Along its edge, someone had carved the outline of a mountain and a single star.',
      'Mara slipped the key into her pocket. Beyond the bridge, the old library stood dark and silent. For the first time in years, she wondered what might be waiting behind its locked doors.'
     ].join('\n\n'));await waitSaved();
     await visible('#sr-history-card');assert.equal(await page.locator('#sr-history-excerpt').textContent(),'First chapter text.');await page.locator('.sr-studio-chapter-options summary').click();await page.locator('#sr-studio-focus').focus();await page.evaluate(()=>window.scrollTo(0,0));
     await page.screenshot({path:path.join(screenshotDir,'1440-writing-representative-light.png'),animations:'disabled'});
     await go('settings');await page.locator('#sr-theme').selectOption('dark');await go('write');await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(screenshotDir,'1440-writing-representative-dark.png'),animations:'disabled'});
   }
   await go('settings');await page.locator('#typeSize').selectOption('extra');assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).fontSize),'28px');await page.locator('#contrast').check();
   for(const route of ['home','library','write','listen','voices','settings']){
     await go(route);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'extra large high contrast reflow: '+route+' at '+viewport.width);
   }
   await screenshot('settings-extra-contrast');
   await page.locator('#contrast').uncheck();await page.locator('#typeSize').selectOption('');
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
