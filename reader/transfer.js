// Both the legacy browser bookshelf and the installed desktop window use this origin.
if(location.origin==='http://127.0.0.1:37941'||window.ShelfFiles){
  $('transfer').hidden=false;
  const note=message=>$('transferStatus').textContent=message;
  const bridge=window.ShelfFiles;
  let busy=false;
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
      if(busy)return;busy=true;
      try{
        if('cancel' in await fileRequest('open')){note('Restore cancelled.');return;}
        const chunks=[];
        for(;;){
          const part=await fileRequest('read');if('done' in part)break;
          chunks.push(Uint8Array.from(atob(part.chunk),c=>c.charCodeAt(0)));
        }
        await restoreFile(new Blob(chunks));
      }catch(e){note(e.message);}finally{busy=false;}
    };
  }
  $('exportShelf').onclick=async()=>{
    if(busy)return;busy=true;
    try{
      checkpoint();
      const tx=db.transaction(['books','texts']);
      const texts=tx.objectStore('texts');
      const [library,keys,values]=await Promise.all([result(tx.objectStore('books').getAll()),result(texts.getAllKeys()),result(texts.getAll())]);
      const locations={};
      for(const key of Object.keys(localStorage))if(key.startsWith('radio:'))locations[key]=localStorage.getItem(key);
      const blob=new Blob([JSON.stringify({format:'story-radio-1',library,texts:Object.fromEntries(keys.map((k,i)=>[k,values[i]])),locations})],{type:'application/json'});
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
    }catch{note('Export failed. Your bookshelf is still here.');}finally{busy=false;}
  };
  $('importShelf').onchange=async event=>{
    const file=event.target.files[0];if(!file)return;
    try{await restoreFile(file);}finally{event.target.value='';}
  };
  async function restoreFile(file){
    let tx;
    try{
      const data=JSON.parse(await file.text());
      if(data.format!=='story-radio-1'||!Array.isArray(data.library)||!data.texts)throw Error();
      const ids=new Set();
      for(const b of data.library){
        if(typeof b.id!=='string'||typeof b.title!=='string'||!Array.isArray(b.chapters)||!b.chapters.length||ids.has(b.id))throw Error();
        ids.add(b.id);
        if(b.image && !/^data:image\/(jpeg|png|webp);base64,/i.test(b.image))throw Error();
        if(b.cast && (!Array.isArray(b.cast)||b.cast.some(p=>typeof p.name!=='string'||(!Object.hasOwn(names,p.voice)&&!(typeof p.voice==='string'&&p.voice.startsWith('android:'))))))throw Error();
        for(const c of b.chapters){
          if(typeof c.id!=='string'||typeof c.title!=='string'||ids.has(c.id))throw Error();
          ids.add(c.id);
          const content=chapterContent(data.texts[c.id]);
          if(typeof content.text!=='string'||(content.ranges && (!Array.isArray(content.ranges)||content.ranges.some(r=>!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<0||r.start>=r.end||r.end>content.text.length||typeof r.name!=='string'))))throw Error();
        }
      }
      tx=db.transaction(['books','texts','shelf'],'readwrite');
      const existing=await result(tx.objectStore('books').getAll());
      const used=new Set(existing.flatMap(b=>[b.id,...b.chapters.map(c=>c.id)]));
      const added=data.library.filter(b=>!used.has(b.id)&&b.chapters.every(c=>!used.has(c.id)));
      const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
      for(const b of added){
        tx.objectStore('books').add(metadata(b));tx.objectStore('shelf').add({id:b.id,title:b.title});
        for(const c of b.chapters)tx.objectStore('texts').put(chapterContent(data.texts[c.id]),c.id);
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
      if(added.length){
        const selection=getSetting('selection',{});
        const active=added.find(b=>b.id===selection.book);
        await selectBook(active?.id||added[0].id,active?selection.chapter:null);
      }
      note('Imported '+added.length+' books. Skipped '+(data.library.length-added.length)+' already on this device.');
    }catch{note('Could not import this file. Choose a Story Radio bookshelf export.');}
  }
}
