const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  try{
    // Exercise document imports, edits and storage before loading the neural model.
    await require('../tests/core-reader.cjs')(browser);
    await require('../tests/writing-recovery.cjs')(browser);
    require('../tests/narration-progressive.test.cjs');
    await require('../tests/narration-pool.test.cjs');
    await require('../tests/narration-progressive.cjs')(browser);
    await require('../tests/narration-parallel.cjs')(browser);
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    async function expand(id){
      const group=page.locator('#'+id);
      if(!await group.evaluate(el=>el.open))await group.locator(':scope > summary').click();
    }
    const go=(route,p=page)=>p.locator('[data-sr-route="'+route+'"]').click();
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
    await page.locator('#dismissNews').click();
    await go('settings');
    await expand('prefs');
    await page.locator('#typeSize').selectOption('extra');
    await page.locator('#contrast').check();
    await page.locator('#spaced').check();
    await page.locator('#announce').uncheck();
    assert.equal(await page.locator('#spokenStatus').getAttribute('aria-live'),'off');
    await page.locator('#roomy').uncheck();
    assert.equal(await page.evaluate(()=>document.body.classList.contains('roomy')),false);
    await go('listen');
    await page.locator('#readAlong').click();
    assert.equal(await page.locator('#readingText').textContent(),'A chapter from version one.');
    await page.locator('#follow').check();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const volume=page.getByRole('slider',{name:'Volume',exact:true});
    await volume.focus();
    await volume.press('Home');
    assert.equal(await page.locator('#audio').evaluate(a=>a.volume),0);
    await volume.press('End');
    await volume.press('ArrowLeft');
    assert.equal(await volume.getAttribute('aria-valuetext'),'99%');
    assert.equal(await page.locator('#audio').evaluate(a=>a.volume),0.99);
    for(const width of [320,390,1024]){
      await page.setViewportSize({width,height:820});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.ok(await page.locator('#play').isVisible());
    }
    await page.setViewportSize({width:390,height:844});
    await go('help');
    const report=page.getByRole('link',{name:'Report a problem'});
    assert.equal(await report.getAttribute('href'),'https://github.com/blackdemon-cyber/story-radio/issues/new?template=bug-report.yml');
    assert.equal(await report.getAttribute('target'),'_blank');
    assert.equal(await page.getByRole('link',{name:'View reports'}).getAttribute('href'),'https://github.com/blackdemon-cyber/story-radio/issues');
    assert.equal(await page.locator('#text').inputValue(),'A chapter from version one.');
    assert.equal(await page.locator('#voice').inputValue(),'af_bella');
    await go('listen');
    await page.locator('#speed').selectOption('1.25');
    await page.locator('#editTab').click();
    await page.locator('#add').click();
    await expand('voiceSettings');
    await page.locator('#character').fill('Maya');
    await page.locator('#add-character').click();
    await page.getByLabel('Voice for Maya').selectOption('bf_emma');
    await page.locator('#text').fill('The door opened. Come in, she said. There was a book waiting on the table.');
    await page.locator('#text').evaluate(el=>{
      const start=el.value.indexOf('Come in');el.setSelectionRange(start,start+'Come in, she said.'.length);
    });
    await page.locator('#assignments').getByRole('button',{name:'Maya'}).click();
    await page.locator('#sentencePanel summary').click();
    await page.locator('#line').selectOption({index:1});
    await page.locator('#sample').click();
    await page.waitForFunction(()=>document.querySelector('#sentenceStatus').textContent.includes('Preview finished'),{},{timeout:180000});
    await page.locator('#applyLine').click();
    assert.equal(await page.locator('#sentenceStatus').textContent(),'Assigned to Maya.');
    const assigned=await page.evaluate(()=>spokenGroups().map(group=>[group[0],group[2]]));
    assert.deepEqual(assigned.map(g=>g[1]),['af_bella','bf_emma','af_bella']);
    assert.ok(!assigned[1][0].includes('Maya:'));
    await page.getByText('Saved on this device',{exact:true}).waitFor({state:'attached'});
    await page.reload();
    await page.waitForFunction(()=>document.querySelector("#audio").volume===0.99);
    await page.waitForFunction(()=>document.querySelector('#text').value.includes('Come in'));
    assert.equal(await page.evaluate(()=>spokenGroups()[1][2]),'bf_emma');
    assert.equal(await page.locator('#news').evaluate(e=>e.open),false);
    assert.equal(await page.locator('#typeSize').inputValue(),'extra');
    assert.equal(await page.locator('#contrast').isChecked(),true);
    assert.equal(await page.locator('#readAlong').getAttribute('aria-pressed'),'true');
    await go('listen');
    await page.locator('#play').click();
    await page.getByText('Playback starts automatically',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('#audio').currentSrc.startsWith('blob:') || document.querySelector('#status').textContent.startsWith('Narration unavailable'),{},{timeout:180000});
    assert.ok(!(await page.locator('#status').textContent()).startsWith('Narration unavailable'),await page.locator('#status').textContent());
    await page.waitForFunction(()=>document.querySelector('#audio').currentTime>1);
    await expand('playbackOptions');
    await page.locator('#bookmark').click();
    const saved=await page.locator('#audio').evaluate(a=>a.currentTime);
    await page.locator('#restart').click();
    await page.locator('#undo').click();
    assert.ok(Math.abs((await page.locator('#audio').evaluate(a=>a.currentTime))-saved)<0.15);
    assert.equal(await page.evaluate(()=>worker===null),true);
    const oldChapter=await page.locator('#chapters').inputValue();
    await go('library');
    await page.locator('#newBook').click();
    await page.locator('#title').fill('Second book');
    await page.locator('#text').fill('A different story.');
    await expand('voiceSettings');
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
    await go('library');
    await page.locator('#books').selectOption('old-book');
    await page.waitForFunction(id=>document.querySelector('#chapters').value===id,oldChapter);
    assert.equal(await page.locator('#speed').inputValue(),'1.25');
    assert.equal(await page.locator('#voice').inputValue(),'af_bella');
    assert.equal(await page.locator('#colour').inputValue(),'#123456');
    assert.ok(await page.evaluate(()=>books.every(summary=>!('chapters' in summary) && !('image' in summary))));
    await page.reload();
    await page.waitForFunction(()=>window.srLibraryReady);
    await go('listen');
    await page.locator('#play').filter({hasText:'Resume from'}).waitFor();
    assert.equal(await page.locator('#chapters').evaluate(e=>e.selectedIndex),1);
    assert.equal(await page.getByLabel('Voice for Maya').inputValue(),'bf_emma');
    await page.locator('#status').filter({hasText:'Ready to play'}).waitFor();
    await go('home');
    await page.locator('#resume').click();
    await page.waitForFunction(t=>{const a=document.querySelector('#audio');return !a.paused && a.currentTime>=t-.15;},saved);
    assert.deepEqual(external,[]);
    await page.locator('#status').filter({hasText:'Chapter finished'}).waitFor({timeout:45000});
    assert.ok(await page.locator('#audio').evaluate(a=>a.duration>1 && a.ended));
    await page.evaluate(async()=>{
      const pcm=new Int16Array(2400).fill(1024);
      const bytes=new Uint8Array(await wave([new Blob([pcm])],24000).arrayBuffer());
      const wav=btoa(String.fromCharCode(...bytes));
      window.StorySpeech={postMessage(raw){
        const {id,op,engine}=JSON.parse(raw);
        const data=op==='list'?{id,engines:{'test.kokoro':'Kokoro 103 speakers'}}:
          engine==='test.kokoro'?{id,wav}:{id,error:'Invalid engine'};
        queueMicrotask(()=>this.onmessage({data:JSON.stringify(data)}));
      }};
      connectDeviceSpeech();
    });
    await page.locator('#editTab').click();
    await expand('voiceSettings');
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#voice').selectOption('android:test.kokoro');
    await go('voices');
    await expand('voiceSettings');
    await page.locator('#privateVoices').check();
    assert.ok(await page.evaluate(()=>spokenGroups().every(g=>!g[2].startsWith('android:'))));
    await page.locator('#privateVoices').uncheck();
    await go('listen');
    await page.locator('#play').click();
    await page.waitForFunction(()=>document.querySelector('#audio').currentTime>0);
    await expand('playbackOptions');
    await page.locator('#testSound').click();
    await page.locator('#soundStatus').filter({hasText:'Sound test finished'}).waitFor();
    // Exercise the Android file-picker message protocol against a fresh bookshelf.
    const fresh=await browser.newPage();let chunks=[],offset=0;
    async function expandFresh(id){const group=fresh.locator('#'+id);if(!await group.evaluate(el=>el.open))await group.locator(':scope > summary').click();}
    await fresh.exposeFunction('fileOperation',({op,chunk})=>{
      if(op==='create')chunks=[];
      if(op==='open')offset=0;
      if(op==='write')chunks.push(chunk);
      if(op==='read')return offset<chunks.length?{chunk:chunks[offset++]}:{done:''};
      return {ok:''};
    });
    await fresh.addInitScript(()=>{window.ShelfFiles={postMessage(raw){window.fileOperation(JSON.parse(raw)).then(reply=>this.onmessage({data:JSON.stringify(reply)}));}};});
    await fresh.goto('http://127.0.0.1:8000');
    await fresh.waitForFunction(()=>!document.getElementById('play').disabled);
    await fresh.evaluate(()=>{
      book.title='Winter';book.image='data:image/png;base64,AA==';book.cast=[{name:'Maya',voice:'bf_emma'}];
      book.narrator='am_puck';chapter.text='Snow fell. '.repeat(7500);chapter.ranges=[{start:0,end:4,name:'Maya'}];
      save();saveText();localWrite('time-'+chapter.id,123);
    });
    await go('settings',fresh);
    await expandFresh('transfer');
    // A backup must never read an incomplete transaction.
    await fresh.waitForFunction(()=>!pendingLibrarySaves()&&!libraryBusy());
    await fresh.locator('#exportShelf').click();
    await fresh.waitForFunction(()=>$('transferStatus').textContent.startsWith('Backup saved')&&!libraryBusy());
    assert.ok(chunks.length>1);
    await fresh.evaluate(async()=>{
      db.close();await result(indexedDB.deleteDatabase('story-radio-native'));localStorage.clear();
    });
    await fresh.reload();await fresh.waitForFunction(()=>!$('play').disabled);
    await fresh.evaluate(()=>$('restoreShelf').click());
    await fresh.waitForFunction(()=>$('backupCounts').textContent.startsWith('1 book to restore'));
    assert.notEqual(await fresh.evaluate(()=>book.title),'Winter');
    await fresh.evaluate(()=>$('cancelRestore').click());
    assert.notEqual(await fresh.evaluate(()=>book.title),'Winter');
    await fresh.evaluate(()=>$('restoreShelf').click());
    await fresh.waitForFunction(()=>!$('backupReview').hidden);
    await fresh.evaluate(()=>$('confirmRestore').click());
    await fresh.waitForFunction(()=>$('transferStatus').textContent.startsWith('Imported 1'));
    assert.deepEqual(await fresh.evaluate(()=>[book.title,book.image,book.narrator,book.cast[0].voice,chapter.text.length,chapter.ranges[0].name,savedSeconds(chapter.id)]),['Winter','data:image/png;base64,AA==','am_puck','bf_emma',82500,'Maya',123]);
    await fresh.evaluate(()=>$('restoreShelf').click());
    await fresh.waitForFunction(()=>$('backupCounts').textContent.startsWith('0 books to restore · 1 already'));
    assert.equal(await fresh.locator('#confirmRestore').isDisabled(),true);
    await fresh.evaluate(()=>$('cancelRestore').click());
    fresh.once('dialog',dialog=>dialog.dismiss());
    await fresh.evaluate(()=>{
      const fake={size:33*1024*1024,text(){throw Error('Oversize backup read before approval');}};
      return $('importShelf').onchange({target:{files:[fake]}});
    });
    assert.equal(await fresh.locator('#transferStatus').textContent(),'Restore cancelled.');
    // A recording larger than the previous 16 MiB maximum plays after reopening.
    await fresh.evaluate(async()=>{
      chapter.text='A winter evening.';chapter.ranges=[];saveText();localWrite('time-'+chapter.id,0);
      $('keepAudio').click();
      createSpeechWorker=()=>({postMessage(){this.onmessage({data:{samples:new Float32Array(9*1024*1024).fill(.025),hz:24000}});},terminate(){}});
      await read();audio.pause();
    });
    await fresh.waitForFunction(()=>$('offlineStatus').textContent.includes('18.0 MiB'));
    await fresh.reload();await fresh.waitForFunction(()=>$('status').textContent==='Ready to play');
    await fresh.evaluate(async()=>{createSpeechWorker=()=>{throw Error('Unexpected synthesis');};await read();});
    await fresh.waitForFunction(()=>audio.currentTime>0 && audio.duration>360);
    await go('listen',fresh);
    await expandFresh('playbackOptions');
    await fresh.locator('#keepAudio').uncheck();
    await fresh.waitForFunction(async()=>await result(db.transaction('pieces').objectStore('pieces').count())===0);
    await go('write',fresh);
    await fresh.locator('#text').fill('A replacement draft.');
    await fresh.waitForFunction(()=>writes.size===0);
    await fresh.reload();
    await fresh.waitForFunction(()=>!$('play').disabled);
    await go('write',fresh);
    fresh.once('dialog',dialog=>dialog.accept());
    await fresh.locator('#restoreDraft').click();
    assert.equal(await fresh.locator('#text').inputValue(),'A winter evening.');
    await fresh.waitForFunction(()=>writes.size===0);
    await fresh.evaluate(()=>{
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){
        if(this.name==='texts'){IDBObjectStore.prototype.put=put;this.transaction.abort();return;}
        return put.apply(this,args);
      };
    });
    await fresh.locator('#text').fill('Keep this unsaved paragraph.');
    await fresh.locator('#unsaved').waitFor();
    await fresh.locator('#title').fill('Winter edited');
    await fresh.waitForFunction(()=>$('save').textContent==='Unsaved writing or book settings need attention.');
    assert.equal(await fresh.locator('#unsaved').isVisible(),true);
    await fresh.getByRole('button',{name:'Retry save'}).click();
    await fresh.locator('#unsaved').waitFor({state:'hidden'});
    await fresh.reload();await fresh.waitForFunction(()=>$('text').value==='Keep this unsaved paragraph.');
    await fresh.close();
    await page.evaluate(async()=>{
      startBook();view(true);$('text').value='One fresh paragraph.\n\nAnother short paragraph.\n\nThe last paragraph.';$('text').oninput();
      const original=openSpeechEngine;
      const order=[];
      openSpeechEngine=()=>({
        terminate(){},postMessage({text}){
          order.push(text);
          setTimeout(()=>this.onmessage({data:{samples:new Float32Array(2400).fill(.2),hz:24000}}),150);
        }
      });
      engine?.terminate();engine=null;
      try{
        view(false);const reading=read();
        while(!running)await new Promise(r=>setTimeout(r,10));
        view(true);sampleVoice(true);
        if(!generating||$('preparation').hidden)throw Error('Preview cancelled preparation');
        await reading;
        if(order.length!==4||!order[1].startsWith('Welcome')||!url||!$('preparation').hidden)
          throw Error('Preview queue or chapter completion failed: '+JSON.stringify(order));
      }finally{stop();engine?.terminate();engine=null;openSpeechEngine=original;}
    });
    const timings=await page.evaluate(async()=>{
      stop();
      const line='The lantern lit the path.';
      const start=performance.now();
      const cold=await renderSpeech(line,'af_heart',sequence);
      const rendered=performance.now();
      worker.terminate();worker=null;
      const reused=await renderSpeech(line,'af_heart',sequence);
      return {coldMs:Math.round(rendered-start),reuseMs:Math.round(performance.now()-rendered),
        reused:cold.pcm===reused.pcm&&worker===null,isolated:crossOriginIsolated};
    });
    assert.ok(timings.reused && timings.isolated);
    console.log('Bundled speech reuse check',JSON.stringify(timings));
    console.log('Passed bookshelf persistence and continuous two-paragraph neural audio playback.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
