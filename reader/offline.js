// Each recording replaces its metadata and all chunks in a single transaction.
const offlineAndroid=location.hostname==='appassets.androidplatform.net'||!!window.ShelfFiles;
const audioChunkBytes=1024*1024;
let activeRecording=null, activeSignature=null, displayRequest=0;
const chunkKeys=id=>IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]);
function completed(tx){
  return new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=()=>no(tx.error||Error('Storage unavailable'));});
}
async function changeDownload(id,blob,signature){
  const tx=db.transaction(['downloads','pieces'],'readwrite'),done=completed(tx);
  const pieces=tx.objectStore('pieces'),meta=tx.objectStore('downloads');
  pieces.delete(chunkKeys(id));
  if(blob){
    let count=0;
    for(let start=0;start<blob.size;start+=audioChunkBytes)pieces.put(blob.slice(start,start+audioChunkBytes),[id,count++]);
    meta.put({signature,count,bytes:blob.size,title:chapter.title,book:book.title},id);
  }else meta.delete(id);
  await done;
}
async function getDownload(id,signature){
  const tx=db.transaction(['downloads','pieces']);
  const meta=await result(tx.objectStore('downloads').get(id));
  if(!meta||meta.signature!==signature)return null;
  const parts=await result(tx.objectStore('pieces').getAll(chunkKeys(id)));
  const wav=new Blob(parts,{type:'audio/wav'});
  return parts.length===meta.count&&wav.size===meta.bytes?wav:null;
}
async function showDownload(){
  if(!offlineAndroid||!chapter)return;
  $('offline').hidden=false;
  const id=chapter.id,request=++displayRequest;
  $('keepAudio').checked=localRead('keep-'+id,false);
  try{
    const meta=await result(db.transaction('downloads').objectStore('downloads').get(id));
    if(chapter.id!==id||request!==displayRequest)return;
    $('offlineStatus').textContent=meta?'Stored on this device · '+(meta.bytes/1048576).toFixed(1)+' MiB':$('keepAudio').checked?'Will save when this chapter is prepared.':'';
  }catch{if(chapter.id===id)$('offlineStatus').textContent='Could not read offline storage.';}
}
async function keepRecording(id,blob,signature){
  try{await changeDownload(id,blob,signature);if(chapter.id===id)await showDownload();await listDownloads();}
  catch{if(chapter.id===id)$('offlineStatus').textContent='Could not save the recording. Check free space. Your book is still saved.';}
}
async function listDownloads(){
  if(!$('downloadList').open)return;
  const store=db.transaction('downloads').objectStore('downloads');
  const [keys,entries]=await Promise.all([result(store.getAllKeys()),result(store.getAll())]);
  const list=$('downloadEntries');list.replaceChildren();
  if(!entries.length)list.textContent='No chapters kept yet.';
  entries.forEach((entry,i)=>{
    const row=document.createElement('div'),label=document.createElement('span'),remove=document.createElement('button');
    label.textContent=entry.book+' · '+entry.title+' · '+(entry.bytes/1048576).toFixed(1)+' MiB ';
    remove.textContent='Remove recording';remove.setAttribute('aria-label','Remove recording of '+entry.title);
    remove.onclick=async()=>{
      try{
        await changeDownload(keys[i],null,null);localWrite('keep-'+keys[i],false);
        await showDownload();await listDownloads();
      }catch{$('offlineStatus').textContent='Could not remove this recording.';}
    };
    row.append(label,remove);list.append(row);
  });
}
function setUpDownloads(){
  $('downloadList').ontoggle=()=>listDownloads().catch(()=>{$('downloadEntries').textContent='Could not read saved recordings.';});
  $('keepAudio').onchange=async()=>{
    const id=chapter.id,keep=$('keepAudio').checked;
    localWrite('keep-'+id,keep);
    if(!keep || activeRecording)await keepRecording(id,keep?activeRecording:null,activeSignature);
    else await showDownload();
  };
}
