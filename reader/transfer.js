// Both the legacy browser bookshelf and the installed desktop window use this origin.
if(location.origin==='http://127.0.0.1:37941'||window.ShelfFiles){
  $('transfer').hidden=false;
  const note=message=>$('transferStatus').textContent=message;
  const bridge=window.ShelfFiles;
  let busy=false,pendingBackup=null;
  const largeBackupBytes=32*1024*1024;
  function allowLarge(){return confirm('This backup exceeds 32 MiB and needs extra memory to open. Continue reading it?');}
  function dismissReview(){pendingBackup=null;$('backupReview').hidden=true;}
  $('cancelRestore').onclick=()=>{dismissReview();note('Restore cancelled.');};
  function fileRequest(op,chunk){
    return new Promise((resolve,reject)=>{
      bridge.onmessage=event=>{
        const reply=JSON.parse(event.data);
        if(reply.error)reject(Error(reply.error));else resolve(reply);
      };
      bridge.postMessage(JSON.stringify({op,chunk}));
    });
  }
  if(bridge){
    $('transfer').querySelector('summary').textContent='Bookshelf backup and restore';
    $('transfer').querySelector('p').textContent='Choose a file outside the app to keep books, covers, chapters, voices and listening positions. Offline recordings can be prepared again. Restoring skips books already on this shelf.';
    $('exportShelf').textContent='Back up my books';
    $('restoreShelf').hidden=false;$('importShelf').hidden=true;
    document.querySelector('label[for="importShelf"]').hidden=true;
    $('restoreShelf').onclick=async()=>{
      if(busy)return;busy=true;dismissReview();
      try{
        if('cancel' in await fileRequest('open')){note('Restore cancelled.');return;}
        const chunks=[];let bytes=0,largeAllowed=false;
        for(;;){
          const part=await fileRequest('read');if('done' in part)break;
          const chunk=Uint8Array.from(atob(part.chunk),c=>c.charCodeAt(0));
          bytes+=chunk.length;
          if(bytes>largeBackupBytes&&!largeAllowed){
            if(!allowLarge()){await fileRequest('close');note('Restore cancelled.');return;}
            largeAllowed=true;
          }
          chunks.push(chunk);
        }
        await previewFile(new Blob(chunks),largeAllowed);
      }catch(e){note(e.message);}finally{busy=false;}
    };
  }
  $('exportShelf').onclick=async()=>{
    if(busy)return;
    if(pendingLibrarySaves()){note('Finish saving or recover unsaved changes before backing up.');return;}
    const release=beginLibraryOperation('bookshelf backup');if(!release){note('Another library operation is in progress.');return;}
    busy=true;
    try{
      checkpoint();
      if(writes.size||failures.size||metadataWrites||failedMetadata.size){note('Finish saving or retry and copy unsaved chapters and book settings before making a backup.');return;}
      const tx=db.transaction(['books','texts']);
      const texts=tx.objectStore('texts');
      const [library,keys,values]=await Promise.all([result(tx.objectStore('books').getAll()),result(texts.getAllKeys()),result(texts.getAll())]);
      const locations={};
      for(const key of Object.keys(localStorage))if(key.startsWith('radio:')&&!key.startsWith('radio:allowed-'))locations[key]=localStorage.getItem(key);
      const blob=new Blob([JSON.stringify({format:'story-radio-1',library,texts:Object.fromEntries(keys.map((k,i)=>[k,backupContent(values[i])])),locations})],{type:'application/json'});
      if(bridge){
        if('cancel' in await fileRequest('create')){note('Backup cancelled.');return;}
        for(let start=0;start<blob.size;start+=49152){
          const bytes=new Uint8Array(await blob.slice(start,start+49152).arrayBuffer());
          await fileRequest('write',btoa(String.fromCharCode(...bytes)));
        }
        await fileRequest('close');note('Backup saved. Your books are ready to restore from this file.');return;
      }
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download='Story-Radio-bookshelf.json';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);note('Bookshelf exported. Keep this file with your personal documents.');
    }catch{note('Export failed. Your bookshelf is still here.');}finally{release();busy=false;}
  };
  $('importShelf').onchange=async event=>{
    const file=event.target.files[0];if(!file)return;
    if(busy)return;busy=true;dismissReview();
    try{await previewFile(file,false);}finally{busy=false;event.target.value='';}
  };
  function backupContent(value){
    const {text,ranges=[]}=chapterContent(value);return {text,ranges};
  }
  // Keep the validated backup and the current shelf independent. Do not
  // replace the listener's global lastPlayed entry with an older checkpoint.
  function recoveredShelf(data){
    const texts=Object.create(null),locations=Object.create(null);
    const library=data.library.map(source=>{
      const id=crypto.randomUUID();
      const selected=data.locations?.['radio:chapter-'+source.id];
      const chapters=source.chapters.map(chapter=>{
        const next=crypto.randomUUID();
        texts[next]=Object.hasOwn(data.texts,chapter.id)?data.texts[chapter.id]:'';
        locations['radio:time-'+next]=data.locations?.['radio:time-'+chapter.id];
        if(selected===JSON.stringify(chapter.id))locations['radio:chapter-'+id]=JSON.stringify(next);
        return {...chapter,id:next};
      });
      return {...source,id,title:source.title+' (recovered copy)',chapters};
    });
    locations['radio:preferences']=data.locations?.['radio:preferences'];
    return {library,texts,locations};
  }
  function candidates(data,existing){
    const used=new Set(existing.flatMap(b=>[b.id,...b.chapters.map(c=>c.id)]));
    return data.library.filter(b=>!used.has(b.id)&&b.chapters.every(c=>!used.has(c.id)));
  }
  async function previewFile(file,largeAllowed){
    try{
      if(file.size>largeBackupBytes&&!largeAllowed&&!allowLarge()){note('Restore cancelled.');return;}
      const data=JSON.parse(await file.text());
      if(data.format!=='story-radio-1'||!Array.isArray(data.library)||!data.texts||typeof data.texts!=='object'||Array.isArray(data.texts))throw Error();
      const ids=new Set();
      for(const b of data.library){
        if(typeof b.id!=='string'||typeof b.title!=='string'||!Array.isArray(b.chapters)||!b.chapters.length||ids.has(b.id))throw Error();
        ids.add(b.id);
        if(b.image!==undefined&&b.image!==null&&b.image!==''&&!validStoryCover(b.image))throw Error();
        if(b.cast && (!Array.isArray(b.cast)||b.cast.some(p=>typeof p.name!=='string'||(!Object.hasOwn(names,p.voice)&&!(typeof p.voice==='string'&&p.voice.startsWith('android:'))))))throw Error();
        for(const c of b.chapters){
          if(typeof c.id!=='string'||typeof c.title!=='string'||ids.has(c.id))throw Error();
          ids.add(c.id);
          const raw=Object.hasOwn(data.texts,c.id)?data.texts[c.id]:'';
          if(typeof raw!=='string'&&(!raw||typeof raw.text!=='string'))throw Error();
          const content=chapterContent(raw);
          if(typeof content.text!=='string'||(content.ranges && (!Array.isArray(content.ranges)||content.ranges.some(r=>!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<0||r.start>=r.end||r.end>content.text.length||typeof r.name!=='string'))))throw Error();
        }
      }
      const existing=await result(db.transaction('books').objectStore('books').getAll());
      const count=candidates(data,existing).length;
      copies.hidden=count===data.library.length;
      copies.textContent='Restore all as copies ('+data.library.length+')';
      pendingBackup=data;$('backupReview').hidden=false;
      $('backupCounts').textContent=count+(count===1?' book':' books')+' to restore · '+(data.library.length-count)+' already on this device';
      $('confirmRestore').disabled=!count;note('Backup checked. Review before restoring.');
    }catch{dismissReview();note('Invalid Story Radio backup. No books were changed.');}
  }
  const copies=document.createElement('button');
  copies.type='button';
  copies.id='restoreCopies';
  $('confirmRestore').after(copies);
  copies.onclick=()=>restore(true);
  $('confirmRestore').onclick=()=>restore(false);
  async function restore(asCopies){
    if(!pendingBackup||busy)return;
    if(pendingLibrarySaves()){note('Finish saving or recover unsaved changes before restoring.');return;}
    const release=beginLibraryOperation('bookshelf restore');if(!release){note('Another library operation is in progress.');return;}
    busy=true;const origin=switching;
    const backup=pendingBackup;dismissReview();
    try{
      const data=asCopies?recoveredShelf(backup):backup;
      const tx=db.transaction(['books','texts','shelf'],'readwrite');
      const existing=await result(tx.objectStore('books').getAll());
      const added=candidates(data,existing);
      const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
      for(const b of added){
        tx.objectStore('books').add(metadata(b));tx.objectStore('shelf').add({id:b.id,title:b.title});
        for(const c of b.chapters)tx.objectStore('texts').add(backupContent(Object.hasOwn(data.texts,c.id)?data.texts[c.id]:''),c.id);
      }
      await done;
      for(const b of added){
        for(const key of ['chapter-'+b.id,...b.chapters.map(c=>'time-'+c.id)]){
          const raw=data.locations?.['radio:'+key];if(typeof raw==='string')try{localWrite(key,JSON.parse(raw));}catch{}
        }
      }
      books=await result(db.transaction('shelf').objectStore('shelf').getAll());
      const getSetting=(key,fallback)=>{try{return JSON.parse(data.locations?.['radio:'+key])??fallback;}catch{return fallback;}};
      if($('importPrefs').checked){
        const imported=getSetting('preferences',{});
        for(const [key,defaultValue] of Object.entries(prefDefaults)){
          if(typeof imported[key]!==typeof defaultValue)continue;
          if(key==='typeSize'&&!['','large','extra'].includes(imported[key]))continue;
          prefs[key]=imported[key];
          if(key==='typeSize')$(key).value=prefs[key];else if(key!=='readAlong')$(key).checked=prefs[key];
        }
        localWrite('preferences',prefs);applyPrefs();
      }
      const last=getSetting('lastPlayed',{});
      if(added.some(b=>b.id===last.book && b.chapters.some(c=>c.id===last.chapter))){
        const b=added.find(b=>b.id===last.book),c=b.chapters.find(c=>c.id===last.chapter);
        localWrite('lastPlayed',last);lastPlayed={...last,title:b.title,heading:c.title,image:b.image,colour:b.colour};
      }
      if(added.length&&switching===origin){
        const selection=getSetting('selection',{});
        const active=added.find(b=>b.id===selection.book);
        await selectBook(active?.id||added[0].id,active?selection.chapter:null);
      }else if(added.length){
        $('books').replaceChildren(...books.map(b=>new Option(b.title||'Untitled book',b.id)));$('books').value=book.id;
      }
      note('Imported '+added.length+(added.length===1?' book. Skipped ':' books. Skipped ')+(data.library.length-added.length)+' already on this device.');
    }catch{note('Could not complete restore. Check device storage and try again.');}finally{release();busy=false;}
  };
}
