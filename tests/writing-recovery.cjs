const assert=require('node:assert/strict');

// Version retention and cross-window recovery safety. Each scenario uses its own browser context,
// so its library, journals and Web Locks cannot affect the other checks.
const url='http://127.0.0.1:8000';
async function open(context){
  const page=await context.newPage();
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(url);
  await page.waitForFunction(()=>window.srLibraryReady);
  await page.evaluate(()=>view(true));
  return page;
}
async function freshContext(browser,init){
  const context=await browser.newContext();
  await context.addInitScript(()=>{
    window.ShelfFiles={};try{localStorage.setItem('radio:writing-tutorial-v1','seen');}catch{}
    window.edit=v=>{$('text').value=v;$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));};
    window.idle=()=>new Promise(r=>{const w=()=>writes.size||activeChapterWrites.size?setTimeout(w,5):r();w();});
    window.saveVersion=async()=>{$('sr-version-save').click();await idle();return $('sr-version-status').textContent;};
    window.storedHistory=async()=>(await result(db.transaction('texts').objectStore('texts').get(chapter.id))).history;
  });
  if(init)await context.addInitScript(init);
  return context;
}
const advanceClock=()=>{const real=Date.now.bind(Date);let offset=0;window.advance=ms=>{offset+=ms;};Date.now=()=>real()+offset;};

async function versionRetention(browser){
  const context=await freshContext(browser,advanceClock);
  try{
    const page=await open(context);
    // Thirteen single replacements create thirteen automatic snapshots; the manual version must stay.
    assert.equal(await page.evaluate(async()=>{edit('Manual draft.'+' word'.repeat(20));await idle();return saveVersion();}),'Version saved.');
    for(let i=0;i<14;i++){
      await page.evaluate(async()=>{$('sr-find-query').value='word';$('sr-replace-text').value='WORD';$('text').setSelectionRange(0,0);$('sr-find-next').click();$('sr-replace-one').click();await idle();});
    }
    let history=await page.evaluate(()=>storedHistory());
    assert.ok(history.some(v=>v.kind==='manual'&&v.text.startsWith('Manual draft.')&&v.text.includes(' word word')),'manual version survives replacements');
    assert.equal(history.filter(v=>v.kind==='auto'||v.kind==='restore').length,12);
    // An hour of automatic checkpoints also leaves it in place.
    for(let i=0;i<14;i++)await page.evaluate(async i=>{advance(5*60*1000+1000);edit('Automatic revision '+i);await idle();},i);
    await page.reload();await page.waitForFunction(()=>window.srLibraryReady);await page.evaluate(()=>view(true));
    history=await page.evaluate(()=>chapter.history);
    assert.equal(history.filter(v=>v.kind==='manual').length,1);
    assert.equal(history.filter(v=>v.kind!=='manual').length,12);
    // Labels show the kind and the limits.
    const labels=await page.evaluate(()=>[...$('sr-version-select').options].map(o=>o.text));
    assert.ok(labels.some(t=>t.includes('Manual · ')));assert.ok(labels.some(t=>t.includes('Automatic · ')));
    assert.match(await page.locator('#sr-version-count').textContent(),/1 of 20 kept versions .* 12 of 12 automatic checkpoints/);
    // Saving the same text again promotes the identical automatic checkpoint instead of duplicating it.
    // The test clock restarts on reload; move past the stored checkpoints first.
    await page.evaluate(async()=>{advance(3*60*60*1000);edit('Promote me');await idle();advance(6*60*1000);edit('Promote me later');await idle();edit('Promote me');await idle();});
    const before=await page.evaluate(()=>chapter.history.length);
    assert.equal(await page.evaluate(()=>saveVersion()),'Version saved.');
    assert.deepEqual(await page.evaluate(()=>[chapter.history.length,chapter.history[0].kind,chapter.history[0].text]),[before,'manual','Promote me']);

    // Manual limit: the 21st kept version is refused with a message; the live text is still saved.
    for(let i=0;i<18;i++)await page.evaluate(async i=>{edit('Kept '+i);await idle();await saveVersion();},i);
    assert.equal(await page.evaluate(()=>chapter.history.filter(v=>v.kind==='manual').length),20);
    const refused=await page.evaluate(async()=>{edit('One too many');await idle();const s=await saveVersion();
      const stored=await result(db.transaction('texts').objectStore('texts').get(chapter.id));
      return [s,stored.text,stored.history.filter(v=>v.kind==='manual').length,!$('unsaved').hidden];});
    assert.match(refused[0],/Version not saved: 20 kept versions is the limit/);
    assert.deepEqual(refused.slice(1),['One too many',20,false]);
    // Explicit deletion: cancelling keeps it; confirming removes exactly that version, then saving works.
    const target=await page.evaluate(()=>{const i=chapter.history.findIndex(v=>v.kind==='manual');$('sr-version-select').value=String(i);$('sr-version-select').onchange();return chapter.history[i].text;});
    page.once('dialog',d=>d.dismiss());
    await page.evaluate(()=>$('sr-version-delete').click());
    assert.equal(await page.evaluate(t=>chapter.history.some(v=>v.text===t&&v.kind==='manual'),target),true);
    page.once('dialog',d=>{assert.match(d.message(),/Delete this manual version/);d.accept();});
    await page.evaluate(async()=>{$('sr-version-delete').click();await idle();});
    assert.equal(await page.locator('#sr-version-status').textContent(),'Version deleted.');
    assert.equal(await page.evaluate(t=>chapter.history.some(v=>v.text===t&&v.kind==='manual'),target),false);
    assert.equal(await page.evaluate(()=>saveVersion()),'Version saved.');
    await page.close();
  }finally{await context.close();}
}

async function legacyAndBudget(browser){
  const context=await freshContext(browser,advanceClock);
  try{
    const page=await open(context);
    // Versions saved by earlier builds carry no kind. They are kept conservatively and labelled.
    await page.evaluate(async()=>{
      edit('Current text');await idle();
      const tx=db.transaction('texts','readwrite'),store=tx.objectStore('texts');
      const legacy=Array.from({length:12},(_,i)=>({text:'Legacy '+i,ranges:[],at:Date.now()-(i+1)*60000}));
      store.put({text:'Current text',ranges:[],previous:null,history:legacy},chapter.id);
      await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});
    });
    await page.reload();await page.waitForFunction(()=>window.srLibraryReady);
    await page.evaluate(()=>view(true));
    assert.ok((await page.evaluate(()=>[...$('sr-version-select').options].map(o=>o.text))).every(t=>t.includes('Earlier version')));
    for(let i=0;i<14;i++)await page.evaluate(async i=>{advance(5*60*1000+1000);edit('Edit '+i);await idle();},i);
    const legacy=await page.evaluate(()=>chapter.history.filter(v=>!v.kind).map(v=>v.text));
    assert.equal(legacy.length,12,'no legacy version is evicted by automatic checkpoints');

    // Byte budget: large kept versions fill it; the next manual version is refused, autos are skipped, text is saved.
    const big=n=>String(n).repeat(600000); // 1.2 MB each in the UTF-16 estimate
    for(let i=1;i<=3;i++)assert.equal(await page.evaluate(async t=>{edit(t);await idle();return saveVersion();},big(i)),'Version saved.');
    const full=await page.evaluate(async t=>{edit(t);await idle();const s=await saveVersion();
      const stored=await result(db.transaction('texts').objectStore('texts').get(chapter.id));
      return [s,stored.text===t,stored.history.filter(v=>v.kind==='manual').length,stored.history.filter(v=>!v.kind).length,JSON.stringify(stored.history).length*2<=4*1024*1024];},big(4));
    assert.match(full[0],/the 4 MiB version budget is full/);
    assert.deepEqual(full.slice(1),[true,3,12,true]);
    const auto=await page.evaluate(async t=>{advance(6*60*1000);edit(t);await idle();
      const stored=await result(db.transaction('texts').objectStore('texts').get(chapter.id));
      return [stored.text===t,stored.history.filter(v=>v.kind==='manual').length];},big(5));
    assert.deepEqual(auto,[true,3]);

    // Storage quota: when adding a version fails, the live text is saved without it and no failure is shown.
    const quota=await page.evaluate(async()=>{
      while(chapter.history.some(v=>v.kind==='manual')){
        $('sr-version-select').value=String(chapter.history.findIndex(v=>v.kind==='manual'));$('sr-version-select').onchange();
        const c=window.confirm;window.confirm=()=>true;$('sr-version-delete').click();window.confirm=c;await idle();
      }
      edit('Quota text');await idle();
      const put=IDBObjectStore.prototype.put,since=Date.now();
      IDBObjectStore.prototype.put=function(value,key){
        if(this.name==='texts'&&Array.isArray(value?.history)&&value.history.some(v=>v.at>=since))throw new DOMException('Quota exceeded','QuotaExceededError');
        return put.call(this,value,key);
      };
      try{
        edit('Quota text, edited');await idle();
        const s=await saveVersion();
        const stored=await result(db.transaction('texts').objectStore('texts').get(chapter.id));
        return [s,stored.text,stored.history.some(v=>v.at>=since),$('unsaved').hidden,failures.size];
      }finally{IDBObjectStore.prototype.put=put;}
    });
    assert.match(quota[0],/Storage is full, so no new version was kept. Your chapter text was saved./);
    assert.deepEqual(quota.slice(1),['Quota text, edited',false,true,0]);
    await page.close();
  }finally{await context.close();}
}

async function crossWindowJournals(browser){
  const context=await freshContext(browser);
  try{
    // Window A has a real save conflict; its journal is its only durable copy of the unsaved text.
    const a=await open(context);
    await a.evaluate(async()=>{
      edit('Saved base');await idle();
      const tx=db.transaction('texts','readwrite');tx.objectStore('texts').put({text:'Written elsewhere',ranges:[]},chapter.id);
      await new Promise(ok=>{tx.oncomplete=ok;});
      edit('A unsaved work');
    });
    await a.waitForFunction(()=>failures.get(chapter.id)?.conflict);
    const aKey=await a.evaluate(()=>journalKey(chapter.id));
    // Window C opens while A is alive: A's draft is not offered as interrupted and cannot be discarded.
    const c=await open(context);
    await c.waitForFunction(()=>!$('sr-recovery-elsewhere').hidden);
    assert.equal(await c.evaluate(()=>$('sr-recovery-list').children.length),0);
    assert.match(await c.locator('#sr-recovery-elsewhere').textContent(),/1 unsaved draft is open in another Story Radio window/);
    // A suspended or throttled window misses heartbeats, but its Web Lock still proves ownership.
    await a.evaluate(()=>localStorage.setItem('sr-draft-heartbeat:'+draftJournalSession,String(Date.now()-60*60*1000)));
    await c.evaluate(()=>showJournalRecovery());
    assert.equal(await c.evaluate(()=>$('sr-recovery-list').children.length),0);
    assert.equal(await c.evaluate(k=>!!localStorage.getItem(k),aKey),true);
    // Ownership is rechecked right before removal, even if a stale list is still on screen.
    const stale=await c.evaluate(async k=>{const raw=localStorage.getItem(k);return (await journalRemovable(k,raw,JSON.parse(raw))).ok;},aKey);
    assert.equal(stale,false);
    // A is closed without saving: its lock is released and C now offers recovery.
    await a.close({runBeforeUnload:false});
    await c.evaluate(async()=>{for(let i=0;i<100;i++){await showJournalRecovery();if($('sr-recovery-list').children.length===1)return;await new Promise(r=>setTimeout(r,100));}throw Error('closed window draft was not offered');});
    assert.match(await c.locator('#sr-recovery-list p').textContent(),/closed without saving/);
    assert.equal(await c.locator('#sr-recovery-list textarea').inputValue(),'A unsaved work');
    // If the journal changes between listing and confirming, the removal check refuses it.
    const changed=await c.evaluate(async k=>{const raw=localStorage.getItem(k),j=JSON.parse(raw);
      localStorage.setItem(k,JSON.stringify({...j,at:j.at+1}));const r=await journalRemovable(k,raw,j);localStorage.setItem(k,raw);return r;},aKey);
    assert.deepEqual([changed.ok,/changed/.test(changed.reason)],[false,true]);
    // A deliberate, confirmed discard of a closed window's draft works.
    c.once('dialog',d=>{assert.match(d.message(),/has not been saved to any book/);d.accept();});
    await c.evaluate(()=>$('sr-recovery-list').querySelectorAll('button')[1].click());
    await c.waitForFunction(()=>$('sr-recovery-status').textContent==='Recovery copy discarded.');
    assert.equal(await c.evaluate(k=>localStorage.getItem(k),aKey),null);
    assert.equal(await c.evaluate(()=>$('sr-recovery').hidden),true);

    // A journal identical to the saved chapter is marked as already saved.
    await c.evaluate(async()=>{
      const stored=chapterContent(await result(db.transaction('texts').objectStore('texts').get(chapter.id)));
      localStorage.setItem('sr-draft-journal-v1:closed-session:'+chapter.id,JSON.stringify({id:chapter.id,label:'Same',content:{text:stored.text,ranges:stored.ranges||[]},at:Date.now()}));
      await showJournalRecovery();
    });
    assert.match(await c.locator('#sr-recovery-list summary').textContent(),/already saved/);
    // A closed-looking session that regains its lock (another window) is not discarded.
    const owner=await context.newPage();await owner.goto(url+'/THIRD-PARTY.txt');
    await owner.evaluate(()=>{navigator.locks.request('sr-draft-session:closed-session',()=>new Promise(()=>{}));});
    await c.evaluate(async()=>{for(let i=0;i<100;i++){await showJournalRecovery();if(!$('sr-recovery-elsewhere').hidden)return;await new Promise(r=>setTimeout(r,100));}throw Error('re-owned draft was not protected');});
    await owner.close();
    await c.close();
  }finally{await context.close();}
}

async function noWebLocksFallback(browser){
  const context=await freshContext(browser,()=>{Object.defineProperty(Navigator.prototype,'locks',{get:()=>undefined,configurable:true});});
  try{
    const page=await open(context);
    const state=await page.evaluate(async()=>{
      const put=(s,text,beat)=>{localStorage.setItem('sr-draft-journal-v1:'+s+':'+chapter.id,JSON.stringify({id:chapter.id,label:s,content:{text,ranges:[]},at:Date.now()}));
        if(beat!==null)localStorage.setItem('sr-draft-heartbeat:'+s,String(beat));};
      put('recent','Recent unsaved',Date.now());put('stale','Stale unsaved',Date.now()-60*60*1000);
      await showJournalRecovery();
      return [...$('sr-recovery-list').children].map(r=>[r.querySelector('summary').textContent.split(' · ')[0],r.querySelector('p').textContent,r.querySelectorAll('button')[1].disabled]);
    });
    const byName=Object.fromEntries(state.map(([n,...rest])=>[n,rest]));
    // A recent heartbeat without Web Locks keeps the draft protected; a stale one is not proof either.
    assert.match(byName.recent[0],/may still be open in another window/);assert.equal(byName.recent[1],true);
    assert.match(byName.stale[0],/cannot confirm whether the window/);assert.equal(byName.stale[1],false);
    page.once('dialog',d=>{assert.match(d.message(),/cannot confirm that the window which wrote it has closed/);d.dismiss();});
    await page.evaluate(()=>[...$('sr-recovery-list').children].find(r=>r.querySelector('summary').textContent.startsWith('stale ')).querySelectorAll('button')[1].click());
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('sr-draft-journal-v1:stale:')).length),1);
    // Recovering the protected draft makes a separate book and keeps the journal.
    await page.evaluate(()=>[...$('sr-recovery-list').children].find(r=>r.querySelector('summary').textContent.startsWith('recent ')).querySelector('button').click());
    await page.waitForFunction(()=>$('sr-recovery-status').textContent.includes('Recovered as a separate book'));
    assert.match(await page.locator('#sr-recovery-status').textContent(),/kept because another window may still use it/);
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('sr-draft-journal-v1:recent:')).length),1);
    await page.close();
  }finally{await context.close();}
}

module.exports=async function checkWritingRecovery(browser){
  await versionRetention(browser);
  await legacyAndBudget(browser);
  await crossWindowJournals(browser);
  await noWebLocksFallback(browser);
};
