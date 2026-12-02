const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    page.on('pageerror',e=>console.error(e.message));
    const external=[];
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if((u.protocol==='http:'||u.protocol==='https:') && u.hostname!=='127.0.0.1'){external.push(u.hostname);return route.abort();}
      return route.continue();
    });
    // Seed a 1.1 library before the first 1.2 visit.
    await page.route('**/seed.html',r=>r.fulfill({contentType:'text/html',body:'<title>Fixture</title>'}));
    await page.goto('http://127.0.0.1:8000/seed.html');
    await page.evaluate(async()=>{
      await new Promise((ok,no)=>{
        const open=indexedDB.open('story-radio-native',1);
        open.onupgradeneeded=()=>open.result.createObjectStore('books',{keyPath:'id'});
        open.onerror=()=>no(open.error);
        open.onsuccess=()=>{
          const d=open.result,t=d.transaction('books','readwrite');
          t.objectStore('books').put({id:'old-book',title:'Rainfall',colour:'#123456',image:'',narrator:'af_bella',cast:[],chapters:[{id:'old-first',title:'Home',text:'A chapter from version one.'}]});
          t.oncomplete=()=>{d.close();ok();};t.onabort=()=>no(t.error);
        };
      });
    });
    await page.goto('http://127.0.0.1:8000');
    await page.locator('#chapters option').first().waitFor({state:'attached'});
    assert.equal(await page.locator('#edit').isHidden(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const report=page.getByRole('link',{name:'Report a problem'});
    assert.equal(await report.getAttribute('href'),'https://github.com/blackdemon-cyber/story-radio/issues/new?template=bug-report.yml');
    assert.equal(await report.getAttribute('target'),'_blank');
    assert.equal(await page.getByRole('link',{name:'View reports'}).getAttribute('href'),'https://github.com/blackdemon-cyber/story-radio/issues');
    assert.equal(await page.locator('#text').inputValue(),'A chapter from version one.');
    assert.equal(await page.locator('#voice').inputValue(),'af_bella');
    await page.locator('#speed').selectOption('1.25');
    await page.locator('#editTab').click();
    await page.locator('#add').click();
    await page.locator('#character').fill('Maya');
    await page.locator('#add-character').click();
    await page.getByLabel('Voice for Maya').selectOption('bf_emma');
    await page.locator('#text').fill('The door opened. Come in, she said. There was a book waiting on the table.');
    await page.locator('#text').evaluate(el=>{
      const start=el.value.indexOf('Come in');el.setSelectionRange(start,start+'Come in, she said.'.length);
    });
    await page.locator('#assignments').getByRole('button',{name:'Maya'}).click();
    const assigned=await page.evaluate(()=>spokenGroups().map(group=>[group[0],group[2]]));
    assert.deepEqual(assigned.map(g=>g[1]),['af_bella','bf_emma','af_bella']);
    assert.ok(!assigned[1][0].includes('Maya:'));
    await page.getByText('Saved on this device',{exact:true}).waitFor({state:'attached'});
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#text').value.includes('Come in'));
    assert.equal(await page.evaluate(()=>spokenGroups()[1][2]),'bf_emma');
    await page.locator('#play').click();
    await page.getByText('Playback starts automatically',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('#audio').currentSrc.startsWith('blob:') || document.querySelector('#status').textContent.startsWith('Narration unavailable'),{},{timeout:180000});
    assert.ok(!(await page.locator('#status').textContent()).startsWith('Narration unavailable'),await page.locator('#status').textContent());
    await page.waitForFunction(()=>document.querySelector('#audio').currentTime>1);
    await page.locator('#bookmark').click();
    const saved=await page.locator('#audio').evaluate(a=>a.currentTime);
    assert.equal(await page.evaluate(()=>worker===null),true);
    const oldChapter=await page.locator('#chapters').inputValue();
    await page.locator('#newBook').click();
    await page.locator('#title').fill('Second book');
    await page.locator('#text').fill('A different story.');
    await page.locator('#voice').selectOption('am_puck');
    await page.locator('#listenTab').click();
    await page.locator('#speed').selectOption('0.75');
    await page.getByText('Saved on this device',{exact:true}).waitFor({state:'attached'});
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#text').value==='A different story.');
    assert.equal(await page.locator('#voice').inputValue(),'am_puck');
    assert.equal(await page.locator('#speed').inputValue(),'0.75');
    assert.equal(await page.locator('#cast select').count(),0);
    assert.match(await page.locator('#lastBook').textContent(),/Rainfall/);
    await page.locator('#books').selectOption('old-book');
    await page.waitForFunction(id=>document.querySelector('#chapters').value===id,oldChapter);
    assert.equal(await page.locator('#speed').inputValue(),'1.25');
    assert.equal(await page.locator('#voice').inputValue(),'af_bella');
    assert.equal(await page.locator('#colour').inputValue(),'#123456');
    assert.ok(await page.evaluate(()=>books.every(summary=>!('chapters' in summary) && !('image' in summary))));
    await page.reload();
    await page.locator('#play').filter({hasText:'Resume from'}).waitFor();
    assert.equal(await page.locator('#chapters').evaluate(e=>e.selectedIndex),1);
    assert.equal(await page.getByLabel('Voice for Maya').inputValue(),'bf_emma');
    await page.getByText('Ready to play',{exact:true}).waitFor();
    await page.locator('#resume').click();
    await page.waitForFunction(t=>{const a=document.querySelector('#audio');return !a.paused && a.currentTime>=t-.15;},saved);
    assert.deepEqual(external,[]);
    await page.getByText('Chapter finished',{exact:true}).waitFor({timeout:45000});
    assert.ok(await page.locator('#audio').evaluate(a=>a.duration>1 && a.ended));
    console.log('Passed bookshelf persistence and continuous two-paragraph neural audio playback.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
