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
    // The journal is marked with the ownership protocol because A held its lock when writing it.
    assert.equal(await a.evaluate(k=>JSON.parse(localStorage.getItem(k)).owner,aKey),'session-lock-v1');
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
    const stale=await c.evaluate(async k=>{const raw=localStorage.getItem(k);return [(await journalRemovable(k,raw)).ok,await removeJournalLocked(k,raw)];},aKey);
    assert.deepEqual(stale,[false,false]);
    // A is closed without saving: its lock is released and C now offers recovery.
    await a.close({runBeforeUnload:false});
    await c.evaluate(async()=>{for(let i=0;i<100;i++){await showJournalRecovery();if($('sr-recovery-list').children.length===1)return;await new Promise(r=>setTimeout(r,100));}throw Error('closed window draft was not offered');});
    assert.match(await c.locator('#sr-recovery-list p').textContent(),/closed without clearing it/);
    assert.equal(await c.locator('#sr-recovery-list textarea').inputValue(),'A unsaved work');
    // A changed payload is refused by the pre-check and by the final check made under the writer's lock.
    const changed=await c.evaluate(async k=>{const raw=localStorage.getItem(k),j=JSON.parse(raw);
      localStorage.setItem(k,JSON.stringify({...j,at:j.at+1}));
      const r=[await journalRemovable(k,raw),await removeJournalLocked(k,raw),localStorage.getItem(k)!==null];
      localStorage.setItem(k,raw);return r;},aKey);
    assert.deepEqual([changed[0].ok,/changed/.test(changed[0].reason),changed[1],changed[2]],[false,true,false,true]);
    // The writer's lock is taken by someone after the ownership query but before removal: the copy is kept.
    const raced=await c.evaluate(async k=>{
      const query=LockManager.prototype.query,name='sr-draft-session:'+journalSession(k);let calls=0,release;
      LockManager.prototype.query=async function(){const r=await query.call(this);
        if(++calls===2)navigator.locks.request(name,()=>new Promise(ok=>{release=ok;}));return r;};
      const confirmBefore=window.confirm;window.confirm=()=>true;
      try{await discardJournal(k,localStorage.getItem(k));}
      finally{LockManager.prototype.query=query;window.confirm=confirmBefore;}
      const kept=localStorage.getItem(k)!==null,status=$('sr-recovery-status').textContent;release?.();
      return [calls>=2,kept,status];},aKey);
    assert.equal(raced[0],true);assert.equal(raced[1],true);assert.match(raced[2],/was kept/);
    // A deliberate, confirmed discard of a demonstrably closed window's draft works.
    await c.evaluate(()=>showJournalRecovery());
    c.once('dialog',d=>{assert.match(d.message(),/Its window has closed/);d.accept();});
    await c.evaluate(()=>$('sr-recovery-list').querySelectorAll('button')[1].click());
    await c.waitForFunction(()=>$('sr-recovery-status').textContent==='Recovery copy discarded.');
    assert.equal(await c.evaluate(k=>localStorage.getItem(k),aKey),null);
    assert.equal(await c.evaluate(()=>$('sr-recovery').hidden),true);

    // Identical text is labelled, but is not proof of a backup and never bypasses ownership.
    const sameKey=await c.evaluate(async()=>{
      const stored=chapterContent(await result(db.transaction('texts').objectStore('texts').get(chapter.id)));
      const k='sr-draft-journal-v1:closed-session:'+chapter.id;
      localStorage.setItem(k,JSON.stringify({id:chapter.id,label:'Same',bookTitle:'Same book',content:{text:stored.text,ranges:stored.ranges||[],previous:{text:'Older draft',ranges:[]}},at:Date.now(),owner:'session-lock-v1'}));
      await showJournalRecovery();return k;
    });
    assert.match(await c.locator('#sr-recovery-list summary').textContent(),/text matches saved chapter/);
    assert.match(await c.locator('#sr-recovery-list p').textContent(),/may also hold an earlier draft/);
    // The list on screen is now stale: another window takes the session's lock. Discard and lock removal refuse.
    const owner=await context.newPage();await owner.goto(url+'/THIRD-PARTY.txt');
    await owner.evaluate(()=>{navigator.locks.request('sr-draft-session:closed-session',()=>new Promise(()=>{}));});
    await c.waitForFunction(async()=>(await navigator.locks.query()).held.some(l=>l.name==='sr-draft-session:closed-session'));
    const held=await c.evaluate(async k=>{const confirmBefore=window.confirm;window.confirm=()=>true;
      try{$('sr-recovery-list').querySelectorAll('button')[1].click();await new Promise(r=>setTimeout(r,300));}finally{window.confirm=confirmBefore;}
      return [localStorage.getItem(k)!==null,$('sr-recovery-status').textContent,await removeJournalLocked(k,localStorage.getItem(k)),localStorage.getItem(k)!==null];},sameKey);
    assert.equal(held[0],true);assert.match(held[1],/open in another window/);assert.deepEqual(held.slice(2),[false,true]);
    assert.equal(await c.evaluate(()=>!$('sr-recovery-elsewhere').hidden&&$('sr-recovery-list').children.length===0),true);
    await owner.close();
    // Recovery of one copy is serialised across windows: while another window recovers it, this one does not.
    await c.evaluate(async()=>{for(let i=0;i<100;i++){await showJournalRecovery();if($('sr-recovery-list').children.length===1)return;await new Promise(r=>setTimeout(r,100));}throw Error('released draft was not offered');});
    const serial=await c.evaluate(async k=>{let release;const holding=new Promise(ok=>navigator.locks.request('sr-draft-recover:'+k,()=>new Promise(r=>{release=r;ok();})));await holding;
      const before=books.length;$('sr-recovery-list').querySelector('button').click();await new Promise(r=>setTimeout(r,300));
      const r=[books.length-before,$('sr-recovery-status').textContent,localStorage.getItem(k)!==null];release();return r;},sameKey);
    assert.equal(serial[0],0);assert.match(serial[1],/being recovered in another window/);assert.equal(serial[2],true);
    await c.evaluate(()=>$('sr-recovery-list').querySelector('button').click());
    await c.waitForFunction(()=>$('sr-recovery-status').textContent.startsWith('Recovered as a separate book'));
    assert.equal(await c.evaluate(k=>localStorage.getItem(k),sameKey),null);
    // After reopening, the recovered book holds both the chapter text and the earlier draft from the copy.
    await c.reload();await c.waitForFunction(()=>window.srLibraryReady);
    const reopened=await c.evaluate(async()=>{const b=books.find(b=>b.title==='Same book (recovered draft)');await selectBook(b.id);return [chapter.previous?.text,!$('restoreDraft').hidden];});
    assert.deepEqual(reopened,['Older draft',true]);

    // A copy without the ownership mark (earlier build, or failed lock request) is never treated as closed,
    // even though nobody holds its lock. Discard and recovery keep it.
    const legacy=await c.evaluate(async()=>{
      const k='sr-draft-journal-v1:unmarked-session:'+chapter.id;
      localStorage.setItem(k,JSON.stringify({id:chapter.id,label:'Unmarked',content:{text:'Unmarked draft',ranges:[]},at:Date.now()}));
      await showJournalRecovery();
      const row=[...$('sr-recovery-list').children].find(r=>r.querySelector('summary').textContent.startsWith('Unmarked'));
      const info=row.querySelector('p').textContent,disabled=row.querySelectorAll('button')[1].disabled;
      const confirmBefore=window.confirm;window.confirm=()=>true;
      try{await discardJournal(k,localStorage.getItem(k));}finally{window.confirm=confirmBefore;}
      const afterDiscard=localStorage.getItem(k)!==null,locked=await removeJournalLocked(k,localStorage.getItem(k));
      const before=books.length;row.querySelector('button').click();
      for(let i=0;i<50&&books.length===before;i++)await new Promise(r=>setTimeout(r,100));
      return [info,disabled,afterDiscard,locked,books.length-before,localStorage.getItem(k)!==null,$('sr-recovery-status').textContent];
    });
    assert.match(legacy[0],/cannot confirm/);assert.deepEqual(legacy.slice(1,6),[true,true,false,1,true]);
    assert.match(legacy[6],/recovery copy was kept.*creates another copy/);
    // A copy whose earlier draft cannot be read is recovered, but the copy is kept.
    const damaged=await c.evaluate(async()=>{
      const k='sr-draft-journal-v1:damaged-session:'+chapter.id;
      localStorage.setItem(k,JSON.stringify({id:chapter.id,label:'Damaged',content:{text:'Main text',ranges:[],previous:{text:'Old',ranges:[{start:0,end:99,name:'x'}]}},at:Date.now(),owner:'session-lock-v1'}));
      await showJournalRecovery();
      const row=[...$('sr-recovery-list').children].find(r=>r.querySelector('summary').textContent.startsWith('Damaged'));
      const before=books.length;row.querySelector('button').click();
      for(let i=0;i<50&&books.length===before;i++)await new Promise(r=>setTimeout(r,100));
      return [books.length-before,localStorage.getItem(k)!==null,$('sr-recovery-status').textContent];
    });
    assert.deepEqual(damaged.slice(0,2),[1,true]);assert.match(damaged[2],/earlier draft could not be read/);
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
      put('recent','Recent unsaved',Date.now());put('stale','Stale unsaved',Date.now()-60*60*1000);put('silent','Suspended unsaved',null);
      await showJournalRecovery();
      return [...$('sr-recovery-list').children].map(r=>[r.querySelector('summary').textContent.split(' · ')[0],r.querySelector('p').textContent,r.querySelectorAll('button')[1].disabled]);
    });
    const byName=Object.fromEntries(state.map(([n,...rest])=>[n,rest]));
    // Without Web Locks, ownership is never treated as proven absent: no discard, whatever the heartbeat says.
    assert.match(byName.recent[0],/may still be open in another window/);assert.equal(byName.recent[1],true);
    for(const n of ['stale','silent']){assert.match(byName[n][0],/cannot confirm that the window which wrote this draft has closed/);assert.equal(byName[n][1],true);}
    // An attempted confirmed discard (bypassing the disabled button) keeps the copy.
    const attempt=await page.evaluate(async()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('sr-draft-journal-v1:stale:'));
      const confirmBefore=window.confirm;window.confirm=()=>true;try{await discardJournal(k,localStorage.getItem(k));}finally{window.confirm=confirmBefore;}
      return [localStorage.getItem(k)!==null,$('sr-recovery-status').textContent];});
    assert.equal(attempt[0],true);assert.match(attempt[1],/cannot confirm/);
    // Recovering makes a separate book and keeps every source copy.
    for(const n of ['stale','recent','silent']){
      const before=await page.evaluate(()=>books.length);
      await page.evaluate(n=>[...$('sr-recovery-list').children].find(r=>r.querySelector('summary').textContent.startsWith(n+' ')).querySelector('button').click(),n);
      await page.waitForFunction(b=>books.length===b+1&&$('sr-recovery-status').textContent.startsWith('Recovered as a separate book'),before);
      assert.match(await page.locator('#sr-recovery-status').textContent(),/recovery copy was kept/);
      assert.equal(await page.evaluate(n=>Object.keys(localStorage).filter(k=>k.startsWith('sr-draft-journal-v1:'+n+':')).length,n),1);
    }
    await page.close();
  }finally{await context.close();}
}

module.exports=async function checkWritingRecovery(browser){
  await versionRetention(browser);
  await legacyAndBudget(browser);
  await crossWindowJournals(browser);
  await noWebLocksFallback(browser);
};
