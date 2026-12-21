const assert=require('node:assert/strict');

// Use a fresh library so the checks cannot change the main playback fixture.
module.exports=async function checkCoreReader(browser){
  const page=await browser.newPage();
  try{
    await page.addInitScript(()=>{window.ShelfFiles={};});
    await page.goto('http://127.0.0.1:8000');
    await page.waitForFunction(()=>window.srLibraryReady);
    const imported=await page.evaluate(async()=>{
      const html='<html><head><title>Metadata</title></head><body><p>One<br>Two</p></body></html>';
      const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>One</w:t><w:br/><w:t>Two</w:t><w:tab/><w:t>Three</w:t><w:cr/><w:t>Four</w:t></w:r></w:p></w:body></w:document>';
      const doc=await importDocx(srZip([['word/document.xml',xml]]));
      const epub=await buildStoryExport({title:'Novel',chapters:[{title:'Sunrise',text:'Morning.'}]},'epub');
      const book=await importEpub(epub.bytes);
      return [htmlStoryText(html),doc[0].text,book.chapters[0].text.match(/Sunrise/g)?.length];
    });
    assert.deepEqual(imported,['One\nTwo','One\nTwo\tThree\nFour',1]);
    const edits=await page.evaluate(async()=>{
      const edit=value=>{
        $('text').value=value;
        $('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
      };
      book.cast=[{name:'Maya',voice:'bf_emma'},{name:'Jay',voice:'am_puck'}];
      save();
      edit('She said hello and goodbye.');
      assignVoice(9,14,'Maya');
      assignVoice(19,26,'Jay');
      localWrite('time-'+chapter.id,754);
      edit('She said heyyylo and goodbye.');
      const result=[chapter.ranges.map(r=>chapter.text.slice(r.start,r.end)),savedSeconds(chapter.id)];
      edit('She said hi and goodbye.');
      result.push(chapter.ranges.map(r=>chapter.text.slice(r.start,r.end)));
      edit('She said  and goodbye.');
      result.push(chapter.ranges.map(r=>chapter.text.slice(r.start,r.end)));
      return result;
    });
    await page.waitForFunction(()=>!writes.size);
    await page.reload();
    await page.waitForFunction(()=>window.srLibraryReady);
    const restored=await page.evaluate(()=>[chapter.ranges.map(r=>r.name),savedSeconds(chapter.id)]);
    const pauses=await page.evaluate(()=>{
      chapter.ranges=[];
      chapter.text='Maya: Wait.\n***\n\nJay: Yes.\n\n---\n\nEnd.';
      return spokenGroups().map(([line,pause,voice])=>[line,pause,voice]);
    });
    const stale=await page.evaluate(async()=>{
      const hash=await recordingHash(spokenGroups());
      const tx=db.transaction('recordings','readwrite');
      tx.objectStore('recordings').put(hash,'hash');
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;});
      status('Checking');
      await checkReady();
      return $('status').textContent==='Ready to play';
    });
    assert.deepEqual({edits,restored,pauses,stale},{
      edits:[['heyyylo','goodbye'],754,['hi','goodbye'],['goodbye']],
      restored:[['Jay'],754],
      pauses:[['Wait.',1.5,'bf_emma'],['Yes.',1.5,'am_puck'],['End.',.42,'af_heart']],
      stale:false
    });
    await page.waitForFunction(()=>!pendingLibrarySaves());
    const original=await page.evaluate(()=>[book.id,chapter.id]);
    const outcome=await page.evaluate(async()=>{
      const id=chapter.id;
      const data={format:'story-radio-1',library:[{...metadata(book),title:'Draft'}],
        texts:{[id]:{text:'Old words',ranges:[{start:0,end:3,name:'Maya'}]}},
        locations:{['radio:time-'+id]:'31',['radio:chapter-'+book.id]:JSON.stringify(id)}};
      data.library[0].chapters.unshift({id:'intro',title:'Opening'});
      data.texts.intro='First chapter';
      const preview=()=>$('importShelf').onchange({target:{files:[new File([JSON.stringify(data)],'draft.json')]}});
      await preview();
      if(!$('confirmRestore').disabled)return 'unsafe default';
      $('cancelRestore').click();
      await preview();
      if(!$('restoreCopies'))return 'missing copy recovery';
      await $('restoreCopies').onclick();
      return $('transferStatus').textContent;
    });
    assert.match(outcome,/Imported 1/);
    await page.reload();
    await page.waitForFunction(()=>window.srLibraryReady);
    const copy=await page.evaluate(()=>[book.id,chapter.id,book.title,chapter.text,chapter.ranges[0]?.name,book.cast[0].voice,savedSeconds(chapter.id)]);
    assert.notEqual(copy[0],original[0]);
    assert.notEqual(copy[1],original[1]);
    assert.deepEqual(copy.slice(2),['Draft (recovered copy)','Old words','Maya','bf_emma',31]);
    const opening=await page.evaluate(async()=>{
      const first=book.chapters[0].id;
      return [first!=='intro',chapterContent(await result(db.transaction('texts').objectStore('texts').get(first))).text];
    });
    assert.deepEqual(opening,[true,'First chapter']);
    const untouched=await page.evaluate(async ids=>{
      await selectBook(...ids);
      return [chapter.text,chapter.ranges[0]?.name,savedSeconds(chapter.id),books.length];
    },original);
    assert.deepEqual(untouched,['She said  and goodbye.','Jay',754,2]);
    // Simulate another writer saving text after preview but before confirmation.
    const collision=await page.evaluate(async()=>{
      const data={format:'story-radio-1',library:[{id:'incoming',title:'Other',chapters:[{id:'race',title:'One'}]}],texts:{race:'backup'}};
      await $('importShelf').onchange({target:{files:[new File([JSON.stringify(data)],'other.json')]}});
      await result(db.transaction('texts','readwrite').objectStore('texts').add('newer draft','race'));
      await $('confirmRestore').onclick();
      const tx=db.transaction(['books','texts','shelf']);
      return Promise.all([result(tx.objectStore('texts').get('race')),result(tx.objectStore('books').count('incoming')),
        result(tx.objectStore('shelf').count('incoming')),libraryBusy()]);
    });
    assert.deepEqual(collision,['newer draft',0,0,false]);
    // Explicit versions survive reload, and restoring keeps the current draft.
    await page.evaluate(()=>{
      $('sr-version-save').click();
    });
    await page.waitForFunction(()=>!writes.size&&$('sr-version-status').textContent==='Version saved.');
    await page.evaluate(()=>{ $('text').value='A newer revision';$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'})); });
    await page.waitForFunction(()=>!writes.size);
    await page.reload();await page.waitForFunction(()=>window.srLibraryReady);
    const history=await page.evaluate(()=>chapter.history.map(v=>v.text));
    assert.ok(history.includes('She said  and goodbye.'));
    await page.evaluate(()=>{const i=chapter.history.findIndex(v=>v.text==='She said  and goodbye.');$('sr-version-select').value=String(i);$('sr-version-select').onchange();});
    assert.equal(await page.locator('#sr-version-preview').inputValue(),'She said  and goodbye.');
    await page.evaluate(()=>{$('sr-version-restore').click();});
    assert.equal(await page.locator('#sr-version-confirm').evaluate(el=>el.hidden),false);
    await page.evaluate(()=>$('sr-version-confirm-no').click());
    assert.equal(await page.evaluate(()=>chapter.text),'A newer revision');
    await page.evaluate(()=>{$('sr-version-restore').click();$('sr-version-confirm-yes').click();});
    await page.waitForFunction(()=>!writes.size);
    assert.deepEqual(await page.evaluate(()=>[chapter.text,chapter.previous.text,chapter.ranges[0]?.name]),['She said  and goodbye.','A newer revision','Jay']);
    // Editor search, replacement, goals and focus preserve the existing chapter.
    await page.evaluate(()=>{view(true);$('sr-find-query').value='goodbye';$('sr-replace-text').value='farewell';$('text').setSelectionRange(0,0);$('sr-find-next').click();});
    assert.equal(await page.evaluate(()=>$('text').value.slice($('text').selectionStart,$('text').selectionEnd)),'goodbye');
    await page.evaluate(()=>$('sr-replace-one').click());await page.waitForFunction(()=>!writes.size);
    assert.deepEqual(await page.evaluate(()=>[chapter.text,chapter.ranges.map(r=>chapter.text.slice(r.start,r.end)),chapter.previous.text]),['She said  and farewell.',['farewell'],'She said  and goodbye.']);
    await page.evaluate(()=>{$('sr-writing-goal').value='100';$('sr-apply-goal').click();$('sr-focus-toggle').click();});
    assert.equal(await page.locator('#sr-focus-toggle').getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#sr-focus-toggle').getAttribute('aria-pressed'),'false');
    await page.reload();await page.waitForFunction(()=>window.srLibraryReady);
    assert.equal(await page.locator('#sr-writing-goal').inputValue(),'100');
    await page.evaluate(()=>{
      $('text').value='One two one';$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
    });
    await page.waitForFunction(()=>!writes.size);
    assert.deepEqual(await page.evaluate(()=>[$('sr-word-count').textContent,$('sr-char-count').textContent,$('sr-goal-progress').textContent]),['3 words','11 characters','3 / 100 words (3%)']);
    await page.evaluate(()=>{$('sr-find-query').value='one';$('sr-replace-text').value='three';});
    page.once('dialog',d=>d.accept());
    await page.evaluate(()=>$('sr-replace-all').click());await page.waitForFunction(()=>!writes.size);
    assert.deepEqual(await page.evaluate(()=>[chapter.text,chapter.previous.text,$('sr-char-count').textContent]),['One two three','One two one','13 characters']);
    // Small goals and large goals reflect actual words, not spaces or rounded whole percentages.
    await page.evaluate(()=>{$('sr-writing-goal').value='2000';$('sr-apply-goal').click();});
    assert.equal(await page.locator('#sr-goal-progress').textContent(),'3 / 2,000 words (0.15%)');
    await page.evaluate(()=>{$('text').value='One two three    ';$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));});
    await page.waitForFunction(()=>!writes.size);
    assert.equal(await page.locator('#sr-goal-progress').textContent(),'3 / 2,000 words (0.15%)');
    await page.evaluate(()=>{$('text').value='One two three four';$('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));});
    await page.waitForFunction(()=>!writes.size);
    assert.equal(await page.locator('#sr-goal-progress').textContent(),'4 / 2,000 words (0.2%)');
    await page.evaluate(()=>{$('sr-writing-goal').value='200';$('sr-apply-goal').click();});
    assert.equal(await page.locator('#sr-goal-progress').textContent(),'4 / 200 words (2%)');
    await page.evaluate(()=>{view(true);$('sr-open-history').click();});
    assert.equal(await page.locator('#sr-history').evaluate(el=>el.open),true);
    // A second writer changes the current chapter after the editor loaded it.
    await page.evaluate(async()=>{
      const tx=db.transaction('texts','readwrite');
      tx.objectStore('texts').put({text:'Newer saved manuscript',ranges:[]},chapter.id);
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;});
      $('text').value='My conflicting unsaved manuscript';
      $('text').dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
    });
    await page.waitForFunction(()=>failures.get(chapter.id)?.conflict);
    const protectedDraft=await page.evaluate(async()=>{
      const stored=await result(db.transaction('texts').objectStore('texts').get(chapter.id));
      return [stored.text,failures.get(chapter.id).content.text,$('unsaved').hidden,
        $('unsavedList').querySelector('button').disabled,pendingLibrarySaves()];
    });
    assert.deepEqual(protectedDraft,['Newer saved manuscript','My conflicting unsaved manuscript',false,true,true]);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(journalKey(chapter.id))).content.text),'My conflicting unsaved manuscript');
    // Reload with the failed save still outstanding. Recovery must not overwrite the newer saved manuscript.
    await page.reload();await page.waitForFunction(()=>window.srLibraryReady);
    assert.equal(await page.evaluate(()=>chapter.text),'Newer saved manuscript');
    assert.equal(await page.locator('#sr-recovery-list textarea').inputValue(),'My conflicting unsaved manuscript');
    await page.evaluate(()=>$('sr-recovery-list').querySelector('button').click());
    await page.waitForFunction(()=>$('sr-recovery-status').textContent.includes('Recovered as a separate book'));
    const recoveryCheck=await page.evaluate(async()=>{
      const stored=await result(db.transaction('texts').objectStore('texts').get(chapter.id));
      const recovered=books.find(b=>b.title.endsWith('(recovered draft)'));
      const rec=await result(db.transaction('books').objectStore('books').get(recovered.id));
      const text=await result(db.transaction('texts').objectStore('texts').get(rec.chapters[0].id));
      return [stored.text,text.text,$('sr-recovery').hidden];
    });
    assert.deepEqual(recoveryCheck,['Newer saved manuscript','My conflicting unsaved manuscript',true]);
    // Walkthrough starts on first visit, is skippable, and never modifies actual manuscripts.
    await page.evaluate(()=>view(true));
    assert.equal(await page.locator('#sr-tutorial-welcome').evaluate(el=>el.hidden),false);
    const tutorialBefore=await page.evaluate(()=>[book.id,chapter.id,chapter.text,books.length,localRead('writing-goal-'+chapter.id,0)]);
    await page.locator('#sr-tutorial-start').click();
    await page.locator('#sr-tutorial-next').click();await page.locator('#sr-tutorial-next').click();
    await page.locator('#sr-practice-set').click();
    assert.equal(await page.locator('#sr-practice-count').textContent(),'6 / 10 words');
    await page.locator('#sr-practice-text').fill('One two three    ');
    assert.equal(await page.locator('#sr-practice-count').textContent(),'3 / 10 words');
    await page.locator('#sr-tutorial-next').click();
    await page.locator('#sr-practice-save').click();await page.locator('#sr-practice-edit').click();await page.locator('#sr-practice-restore').click();
    assert.equal(await page.locator('#sr-practice-version-text').inputValue(),'The young knight entered the castle.');
    await page.locator('#sr-tutorial-next').click();await page.locator('#sr-practice-replace').click();
    assert.equal(await page.locator('#sr-practice-find-text').inputValue(),'The wizard saw another wizard.');
    await page.locator('#sr-tutorial-exit').click();
    assert.deepEqual(await page.evaluate(()=>[book.id,chapter.id,chapter.text,books.length,localRead('writing-goal-'+chapter.id,0)]),tutorialBefore);
    await page.reload();await page.waitForFunction(()=>window.srLibraryReady);await page.evaluate(()=>view(true));
    assert.equal(await page.locator('#sr-tutorial-welcome').evaluate(el=>el.hidden),true);
    await page.locator('#sr-tutorial-reopen').click();await page.keyboard.press('Escape');
    assert.equal(await page.locator('#sr-writing-tutorial').evaluate(el=>el.open),false);
    // New Book is directly accessible in Writing Studio; the previous manuscript stays intact.
    const oldBook=await page.evaluate(()=>[book.id,chapter.id,books.length]);
    await page.evaluate(()=>view(true));
    await page.locator('#sr-writing-new-book').click();
    await page.waitForFunction(()=>!pendingLibrarySaves());
    assert.deepEqual(await page.evaluate(()=>[book.title,chapter.text,books.length]),['Untitled book','',oldBook[2]+1]);
    assert.notEqual(await page.evaluate(()=>book.id),oldBook[0]);
    assert.equal(await page.evaluate(async id=>(await result(db.transaction('texts').objectStore('texts').get(id))).text,oldBook[1]),'Newer saved manuscript');

  }finally{await page.close();}
};
