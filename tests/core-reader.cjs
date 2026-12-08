const assert=require('node:assert/strict');

// Use a fresh library so the checks cannot change the main playback fixture.
module.exports=async function checkCoreReader(browser){
  const page=await browser.newPage();
  try{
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
  }finally{await page.close();}
};
