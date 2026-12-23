const $=id=>document.getElementById(id), audio=$('audio');
const names={af_heart:'Heart · American woman',am_michael:'Michael · American man',bf_emma:'Emma · British woman',bm_george:'George · British man',af_bella:'Bella · American woman',am_puck:'Puck · American man'};
for(const [id,label] of Object.entries(names)) $('voice').add(new Option(label,id));
let db,books=[],book,chapter,worker,url,sequence=0,readyKey='',generating=false;
function status(msg,spoken=msg){$('status').textContent=msg;announcePlayback(spoken);}
const chapterEntry=i=>({id:crypto.randomUUID(),title:'Chapter '+i,text:''});
function newBook(){return {id:crypto.randomUUID(),title:'Untitled book',colour:'#315d47',image:'',chapters:[chapterEntry(1)]};}
function result(request){
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
let writeNumber=0, switching=0, metadataWrites=0;
let libraryOperation=null;
function beginLibraryOperation(label){
  if(libraryOperation)return null;
  const token={label};libraryOperation=token;
  return ()=>{if(libraryOperation===token)libraryOperation=null;};
}
function libraryBusy(){return libraryOperation!==null;}
function pendingLibrarySaves(){return !!(writes.size||failures.size||metadataWrites||failedMetadata.size);}
const metadataRecovery=createMetadataRecovery(),failedMetadata=metadataRecovery.failed;
function readyForUpdate(){
  if(!db||libraryBusy()||pendingLibrarySaves())return false;
  checkpoint();return true;
}
function savedMessage(){
  if(failures.size||failedMetadata.size)return 'Unsaved writing or book settings need attention.';
  if(writes.size||metadataWrites)return 'Saving…';
  return 'Saved on this device';
}
function displayMetadataFailures(){
  const list=$('sr-metadata-list');$('sr-metadata-recovery').hidden=!failedMetadata.size;list.replaceChildren();
  for(const id of failedMetadata){
    const entry=metadataRecovery.entries.get(id);if(!entry)continue;
    const row=document.createElement('div'),label=document.createElement('strong'),retry=document.createElement('button'),copy=document.createElement('button');
    label.textContent=(entry.snapshot.title||'Untitled book')+' ';retry.type='button';copy.type='button';retry.textContent=entry.inFlight?'Retrying…':'Retry book save';retry.disabled=entry.inFlight;
    retry.onclick=()=>{const latest=metadataRecovery.entries.get(id);if(latest&&!latest.inFlight)save(book?.id===id?book:latest.snapshot);};
    copy.textContent='Copy book settings';
    copy.onclick=async()=>{
      const latest=metadataRecovery.entries.get(id);if(!latest)return;
      const text=JSON.stringify({format:'story-radio-metadata-recovery-1',book:latest.snapshot},null,2);
      try{await navigator.clipboard.writeText(text);copy.textContent='Copied';}
      catch{const field=document.createElement('textarea');field.readOnly=true;field.value=text;field.setAttribute('aria-label','Unsaved book metadata JSON');row.append(field);field.focus();field.select();}
    };
    row.append(label,retry,copy);list.append(row);
  }
}
function reportWrite(tx,entry){
  metadataWrites++;++writeNumber;
  $('save').textContent='Saving…';displayMetadataFailures();
  const finish=success=>{metadataWrites--;const latest=metadataRecovery.settle(entry,success);
    if(latest){displayMetadataFailures();if(book?.id===entry.id)refreshChapterOrderControls();}
    $('save').textContent=savedMessage();
  };
  tx.oncomplete=()=>finish(true);tx.onabort=()=>finish(false);
}
const writes=new Map(), failures=new Map(), chapterBaselines=new Map(), activeChapterWrites=new Set();
let editingSession=false;
// A separate key per window and chapter prevents one writer clearing another's recovery.
const draftJournalPrefix='sr-draft-journal-v1:', draftJournalSession=crypto.randomUUID();
// Set only once this window holds its session lock. Journals without the marker (earlier builds, or a window whose
// lock request failed) can never be proven closed by finding the lock free, so they are treated as ownership unknown.
const draftOwnerProtocol='session-lock-v1';
let draftLockHeld=false;
const journalKey=id=>draftJournalPrefix+draftJournalSession+':'+id;
function journalDraft(id,entry){
  try{
    localStorage.setItem(journalKey(id),JSON.stringify({id,label:entry.label,bookTitle:entry.bookTitle,
      chapterTitle:entry.chapterTitle,cast:entry.cast,narrator:entry.narrator,content:entry.content,at:Date.now(),
      ...(draftLockHeld?{owner:draftOwnerProtocol}:{})}));
    return true;
  }catch{return false;}
}
function clearJournal(id){try{localStorage.removeItem(journalKey(id));}catch{}}
function validDraftContent(c){
  return !!c && typeof c.text==='string' && Array.isArray(c.ranges) &&
    c.ranges.every(r=>r&&Number.isInteger(r.start)&&Number.isInteger(r.end)&&r.start>=0&&r.start<r.end&&r.end<=c.text.length&&typeof r.name==='string');
}
// Window ownership of a journal. Web Locks are released by the browser when a window closes or crashes,
// and stay held while a background window is throttled or suspended. A heartbeat is only a conservative hint:
// a fresh heartbeat keeps a journal protected, but a stale one never proves that its window has closed.
const draftSessionLockPrefix='sr-draft-session:', draftHeartbeatPrefix='sr-draft-heartbeat:';
const draftHeartbeatInterval=15*1000, draftHeartbeatFresh=2*60*1000;
const draftLocks=(()=>{try{const l=navigator.locks;return l&&typeof l.request==='function'&&typeof l.query==='function'?l:null;}catch{return null;}})();
if(draftLocks){
  try{draftLocks.request(draftSessionLockPrefix+draftJournalSession,{mode:'exclusive'},()=>{draftLockHeld=true;return new Promise(()=>{});}).catch(()=>{});}catch{}
}
function draftHeartbeat(){try{localStorage.setItem(draftHeartbeatPrefix+draftJournalSession,String(Date.now()));}catch{}}
draftHeartbeat();setInterval(draftHeartbeat,draftHeartbeatInterval);
addEventListener('pageshow',draftHeartbeat);
addEventListener('pagehide',()=>{try{localStorage.removeItem(draftHeartbeatPrefix+draftJournalSession);}catch{}});
function journalSession(key){return key.slice(draftJournalPrefix.length).split(':')[0];}
// 'open': another window holds the session lock. 'maybe-open': ownership unknown but recently active.
// 'closed': Web Locks show no owner and no recent heartbeat. 'unknown': no Web Locks and no recent heartbeat.
function draftHeartbeatRecent(session){
  let beat=NaN;
  try{beat=Number(localStorage.getItem(draftHeartbeatPrefix+session));}catch{return true;}
  return Number.isFinite(beat)&&beat>0&&Date.now()-beat<draftHeartbeatFresh;
}
async function draftSessionState(session){
  const recent=draftHeartbeatRecent(session);
  if(draftLocks){
    try{
      const q=await draftLocks.query(),name=draftSessionLockPrefix+session;
      if([...(q.held||[]),...(q.pending||[])].some(l=>l.name===name))return 'open';
      return recent?'maybe-open':'closed';
    }catch{}
  }
  return recent?'maybe-open':'unknown';
}
async function journalState(key,draft){
  const state=await draftSessionState(journalSession(key));
  return state==='closed'&&draft?.owner!==draftOwnerProtocol?'unknown':state;
}
const sameDraftContent=(a,b)=>!!a&&!!b&&a.text===b.text&&JSON.stringify(a.ranges||[])===JSON.stringify(b.ranges||[]);
async function storedChapterContent(id){
  return chapterContent(await result(db.transaction('texts').objectStore('texts').get(id)));
}
function readJournal(key){
  let raw=null,draft=null;
  try{raw=localStorage.getItem(key);draft=JSON.parse(raw);}catch{return null;}
  if(!draft||typeof draft.id!=='string'||typeof draft.label!=='string'||!validDraftContent(draft.content))return null;
  return {raw,draft};
}
let recoveryRender=0;
async function showJournalRecovery(){
  const token=++recoveryRender, rows=[];
  let elsewhere=0;
  try{
    const keys=Object.keys(localStorage);
    for(const key of keys){
      if(!key.startsWith(draftJournalPrefix)||key.startsWith(draftJournalPrefix+draftJournalSession+':'))continue;
      const found=readJournal(key);if(!found)continue;
      const state=await journalState(key,found.draft);
      if(state==='open'){elsewhere++;continue;}
      let saved=false;
      try{saved=sameDraftContent(found.draft.content,await storedChapterContent(found.draft.id));}catch{}
      rows.push({key,...found,state,saved});
    }
    // Heartbeats hold no writing. Remove only stale ones whose window left no journal.
    for(const key of keys){
      if(!key.startsWith(draftHeartbeatPrefix)||key===draftHeartbeatPrefix+draftJournalSession)continue;
      const session=key.slice(draftHeartbeatPrefix.length);
      if(keys.some(k=>k.startsWith(draftJournalPrefix+session+':')))continue;
      if(Date.now()-Number(localStorage.getItem(key))>=draftHeartbeatFresh)localStorage.removeItem(key);
    }
  }catch{
    if(token!==recoveryRender)return;
    $('sr-recovery').hidden=false;$('sr-recovery-status').textContent='Recovery storage is unavailable. Saved books are unchanged.';return;
  }
  if(token!==recoveryRender)return;
  const list=$('sr-recovery-list');list.replaceChildren();
  for(const item of rows)list.append(journalRecoveryRow(item));
  const note=$('sr-recovery-elsewhere');
  note.hidden=!elsewhere;
  note.textContent=elsewhere?(elsewhere===1?'1 unsaved draft is':elsewhere+' unsaved drafts are')+' open in another Story Radio window. Return to that window to finish saving or copy it there.':'';
  $('sr-recovery').hidden=!rows.length&&!elsewhere;
}
function journalRecoveryRow({key,raw,draft,state,saved}){
  const row=document.createElement('details'),title=document.createElement('summary'),preview=document.createElement('textarea');
  const info=document.createElement('p'),restore=document.createElement('button'),discard=document.createElement('button');
  const at=Number.isFinite(draft.at)?new Date(draft.at).toLocaleString():'unknown time';
  // Matching text is shown as information only: the copy may also hold an earlier draft, so it is not proof of a backup.
  const match=saved?' Its chapter text matches the saved chapter, but the recovery copy may also hold an earlier draft.':'';
  title.textContent=draft.label+' · '+at+(saved?' · text matches saved chapter':'');
  info.textContent=state==='closed'?'The window that wrote this draft has closed without clearing it.'+match:
    state==='maybe-open'?'This draft may still be open in another window. You can recover a copy as a separate book; the recovery copy is kept.'+match:
    'Story Radio cannot confirm that the window which wrote this draft has closed (for example, it came from an earlier version or this browser lacks window locks), so the recovery copy is kept and cannot be discarded here. You can recover it as a separate book; keep important work safe with export or bookshelf backup.'+match;
  preview.readOnly=true;preview.value=draft.content.text;preview.setAttribute('aria-label','Recovery draft text');
  restore.type=discard.type='button';restore.textContent='Recover as separate book';discard.textContent='Discard recovery copy';
  discard.disabled=state!=='closed';
  restore.onclick=()=>recoverJournal(key,raw,draft,restore,discard);
  discard.onclick=()=>discardJournal(key,raw);
  row.append(title,info,preview,restore,discard);return row;
}
// Removal fails closed: only a session that Web Locks show as closed, with no recent heartbeat and an unchanged copy.
async function journalRemovable(key,raw){
  const current=readJournal(key);
  if(!current||current.raw!==raw)return {ok:false,reason:'This recovery copy changed. It was kept and the list has been refreshed.'};
  const state=await journalState(key,current.draft);
  if(state==='open')return {ok:false,reason:'This draft is open in another window. It was kept.'};
  if(state==='maybe-open')return {ok:false,reason:'This draft may still be open in another window. It was kept.'};
  if(state!=='closed')return {ok:false,reason:'This browser cannot confirm that the window which wrote this draft has closed. It was kept.'};
  return {ok:true};
}
// Hold the writer's own session lock across the final check and the synchronous removal, so the writer
// cannot be running while its copy is removed. Never held across a confirmation dialog.
async function removeJournalLocked(key,raw){
  if(!draftLocks)return false;
  const session=journalSession(key);
  try{
    return await draftLocks.request(draftSessionLockPrefix+session,{mode:'exclusive',ifAvailable:true},lock=>{
      if(!lock||draftHeartbeatRecent(session))return false;
      if(localStorage.getItem(key)!==raw||readJournal(key)?.draft.owner!==draftOwnerProtocol)return false;
      localStorage.removeItem(key);return true;
    });
  }catch{return false;}
}
async function discardJournal(key,raw){
  const status=$('sr-recovery-status');
  const before=await journalRemovable(key,raw);
  if(!before.ok){status.textContent=before.reason;void showJournalRecovery();return;}
  if(!confirm('Discard this recovery copy? Its window has closed, and its text may not be in any book. Your saved books will not change.'))return;
  const after=await journalRemovable(key,raw);
  if(!after.ok){status.textContent=after.reason;void showJournalRecovery();return;}
  const removed=await removeJournalLocked(key,raw);
  await showJournalRecovery();
  status.textContent=removed?'Recovery copy discarded.':'The recovery copy was kept: its window may have reopened, or the copy changed.';
}
// Only one window recovers a given copy at a time, so two windows cannot each create a recovered book.
async function recoverJournal(key,raw,draft,restore,discard){
  const status=$('sr-recovery-status');
  if(libraryBusy()||pendingLibrarySaves()){status.textContent='Finish current saves before recovering.';return;}
  if(!draftLocks)return recoverJournalNow(key,raw,draft,restore,discard);
  let busy=false;
  try{
    await draftLocks.request('sr-draft-recover:'+key,{mode:'exclusive',ifAvailable:true},async lock=>{
      if(!lock){busy=true;return;}
      await recoverJournalNow(key,raw,draft,restore,discard);
    });
  }catch{status.textContent='Recovery could not start. The recovery copy was kept.';return;}
  if(busy)status.textContent='This draft is being recovered in another window. The recovery copy was kept.';
}
async function recoverJournalNow(key,raw,draft,restore,discard){
  const current=readJournal(key);
  if(!current||current.raw!==raw){$('sr-recovery-status').textContent='This recovery copy changed or was already recovered. The list has been refreshed.';void showJournalRecovery();return;}
  if(await journalState(key,current.draft)==='open'){$('sr-recovery-status').textContent='This draft is open in another window. It was kept.';void showJournalRecovery();return;}
  // Carry over the earlier draft too. Anything that cannot be carried over faithfully keeps the source copy.
  const stored=draft.content.previous;
  const previous=stored&&typeof stored.text==='string'&&stored.ranges===undefined?{text:stored.text,ranges:[]}:stored;
  const previousOk=previous==null||validDraftContent(previous);
  const release=beginLibraryOperation('draft recovery');if(!release)return;
  restore.disabled=discard.disabled=true;
  try{
    const recovered=newBook(),c=recovered.chapters[0];
    recovered.title=(typeof draft.bookTitle==='string'?draft.bookTitle:draft.label)+' (recovered draft)';
    c.title=typeof draft.chapterTitle==='string'?draft.chapterTitle:'Recovered chapter';
    recovered.cast=Array.isArray(draft.cast)?draft.cast.filter(x=>x&&typeof x.name==='string'&&typeof x.voice==='string'&&(Object.hasOwn(names,x.voice)||x.voice.startsWith('android:'))).map(x=>({name:x.name,voice:x.voice})):[];
    if(typeof draft.narrator==='string'&&(Object.hasOwn(names,draft.narrator)||draft.narrator.startsWith('android:')))recovered.narrator=draft.narrator;
    const tx=db.transaction(['books','shelf','texts'],'readwrite');
    const done=new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=()=>no(tx.error);});
    tx.objectStore('books').add(metadata(recovered));tx.objectStore('shelf').add({id:recovered.id,title:recovered.title});
    tx.objectStore('texts').add({text:draft.content.text,ranges:draft.content.ranges,
      previous:previousOk&&previous?{text:previous.text,ranges:previous.ranges}:null},c.id);
    await done;
    books=await result(db.transaction('shelf').objectStore('shelf').getAll());
    // The text is now in a separate book. The copy is removed only when its window is demonstrably closed
    // and everything in it was carried over.
    const removed=previousOk&&(await journalRemovable(key,raw)).ok&&await removeJournalLocked(key,raw);
    $('books').replaceChildren(...books.map(b=>new Option(b.title||'Untitled book',b.id)));$('books').value=book.id;
    document.dispatchEvent(new Event('sr-library-selection'));
    await showJournalRecovery();
    $('sr-recovery-status').textContent='Recovered as a separate book in your library.'+(removed?'':!previousOk?
      ' Its earlier draft could not be read, so the recovery copy was kept.':
      ' The recovery copy was kept because this browser cannot confirm that the window which wrote it has closed. Recovering it again creates another copy.');
  }catch{$('sr-recovery-status').textContent='Recovery could not finish. The recovery copy was not intentionally removed.';void showJournalRecovery();}
  finally{release();}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&db&&window.srLibraryReady)void showJournalRecovery();});
// History is stored atomically with the chapter. The live text is always saved, even when a version cannot be kept.
// Manual versions, and untyped versions from earlier builds, are never evicted automatically: only the user deletes them.
// Automatic checkpoints (kind 'auto', or 'restore' before a restore/replace) replace the oldest automatic checkpoint.
const manualVersionLimit=20, autoVersionLimit=12, historyBytes=4*1024*1024, historyInterval=5*60*1000;
const protectedVersion=v=>v.kind!=='auto'&&v.kind!=='restore';
const historySize=h=>JSON.stringify(h).length*2;
function historySnapshot(c){return {text:c.text,ranges:c.ranges||[]};}
function trimAutomatic(history,keep){
  // Remove the oldest automatic checkpoints first; never a protected one. `keep` is removed only as a last resort.
  const autos=()=>history.filter(v=>!protectedVersion(v));
  while(autos().length>autoVersionLimit||historySize(history)>historyBytes){
    const victims=autos().filter(v=>v!==keep);
    const victim=victims.length?victims[victims.length-1]:autos().includes(keep)?keep:null;
    if(!victim)break;
    history.splice(history.indexOf(victim),1);
  }
  return history;
}
function buildChapterRecord(stored,entry){
  const old=chapterContent(stored), next=entry.content;
  // Keep every valid stored version. Earlier builds trimmed to 12; nothing older is dropped here.
  let history=Array.isArray(old.history)?old.history.filter(v=>v&&Number.isFinite(v.at)&&validDraftContent(v)):[];
  let deleted=false,added=false,rejected=null;
  if(entry.deleteVersion){
    const i=history.findIndex(v=>versionIdentity(v)===entry.deleteVersion);
    if(i>=0){history.splice(i,1);deleted=true;}
  }
  const manual=entry.historyMode==='manual';
  const candidate=manual?historySnapshot(next):historySnapshot(old);
  const changed=JSON.stringify(historySnapshot(old))!==JSON.stringify(historySnapshot(next));
  const now=Date.now(),newest=history[0];
  const want=!entry.skipHistory&&entry.historyMode!=='delete'&&(manual||(changed&&(entry.historyMode==='restore'||!newest||now-newest.at>=historyInterval)));
  if(want&&(candidate.text.length||entry.historyMode)){
    const kind=manual?'manual':entry.historyMode==='restore'?'restore':'auto';
    const same=newest&&JSON.stringify(historySnapshot(newest))===JSON.stringify(candidate);
    if(same){
      if(manual&&!protectedVersion(newest)){
        // Promote the identical automatic checkpoint, if the manual limit allows it.
        if(history.filter(protectedVersion).length>=manualVersionLimit)rejected='count';
        else{newest.kind='manual';added=true;}
      }else if(manual)added=true;
    }else{
      const fresh={...candidate,at:now,kind};
      if(manual&&history.filter(protectedVersion).length>=manualVersionLimit)rejected='count';
      else{
        const trial=trimAutomatic([fresh,...history],fresh);
        if(!trial.includes(fresh)||historySize(trial)>historyBytes){if(manual)rejected='bytes';}
        else{history=trial;added=true;}
      }
    }
  }
  trimAutomatic(history,null);
  return {record:{...next,history},added,rejected,deleted};
}
function versionKindLabel(v){return v.kind==='manual'?'Manual':v.kind==='auto'?'Automatic':v.kind==='restore'?'Before restore or replace':'Earlier version';}
let historySelection=null, pendingVersionRestore=null;
const versionIdentity=v=>v?JSON.stringify([v.at,v.text,v.ranges]):null;
function cancelVersionRestore(){
  pendingVersionRestore=null;$('sr-version-confirm').hidden=true;
}
function refreshHistory(selectNewest=false){
  const select=$('sr-version-select'), history=Array.isArray(chapter?.history)?chapter.history:[];
  const busy=!chapter||writes.has(chapter.id)||failures.has(chapter.id);
  let index=selectNewest===true?0:history.findIndex(v=>versionIdentity(v)===historySelection);
  if(index<0)index=0;
  select.replaceChildren(...history.map((v,i)=>new Option((i===0?'Newest · ':'')+versionKindLabel(v)+' · '+new Date(v.at).toLocaleString()+' · '+v.text.length+' characters',String(i))));
  if(history.length)select.value=String(index);
  historySelection=versionIdentity(history[index]);
  $('sr-version-preview').value=history[index]?.text||'';
  const kept=history.filter(protectedVersion).length,autos=history.length-kept,percent=Math.ceil(historySize(history)/historyBytes*100);
  $('sr-version-count').textContent=history.length?kept+' of '+manualVersionLimit+' kept versions (manual or earlier) · '+autos+' of '+autoVersionLimit+' automatic checkpoints · '+percent+'% of the 4 MiB version budget used.':'No saved versions yet. Write a chapter and choose Save current version.';
  $('sr-version-availability').textContent=chapter&&failures.has(chapter.id)?'Resolve the unsaved chapter warning before using version history.':busy?'Waiting for chapter autosave to finish.':'Ready.';
  $('sr-version-save').disabled=busy;
  $('sr-version-restore').disabled=busy||!history.length;
  $('sr-version-delete').disabled=busy||!history.length;
  select.disabled=!history.length;
  if(busy||pendingVersionRestore?.key!==historySelection)cancelVersionRestore();
}
$('sr-version-select').onchange=()=>{
  const v=chapter.history?.[Number($('sr-version-select').value)];historySelection=versionIdentity(v);
  $('sr-version-preview').value=v?.text||'';cancelVersionRestore();
};
$('sr-version-save').onclick=()=>{
  if(!chapter||writes.has(chapter.id)||failures.has(chapter.id))return;
  cancelVersionRestore();$('sr-version-status').textContent='Saving version…';saveText('manual');
};
$('sr-version-restore').onclick=()=>{
  if(!chapter||writes.has(chapter.id)||failures.has(chapter.id))return;
  const selected=chapter.history?.[Number($('sr-version-select').value)];
  if(!selected)return;
  if(JSON.stringify(historySnapshot(selected))===JSON.stringify(historySnapshot(chapter))){
    $('sr-version-status').textContent='This version already matches your current chapter.';return;
  }
  pendingVersionRestore={chapterId:chapter.id,key:versionIdentity(selected),current:JSON.stringify(historySnapshot(chapter))};
  $('sr-version-confirm').hidden=false;$('sr-version-confirm-text').textContent='Restore the selected version ('+selected.text.length+' characters)? Your current writing will be kept as the previous draft.';
  $('sr-version-confirm-yes').focus();
};
$('sr-version-delete').onclick=()=>{
  if(!chapter||writes.has(chapter.id)||failures.has(chapter.id))return;
  const selected=chapter.history?.[Number($('sr-version-select').value)];
  if(!selected)return;
  cancelVersionRestore();
  if(!confirm('Delete this '+versionKindLabel(selected).toLowerCase()+' version from '+new Date(selected.at).toLocaleString()+'? This cannot be undone. Your current chapter text will not change.'))return;
  if(!chapter||writes.has(chapter.id)||failures.has(chapter.id)||!chapter.history?.includes(selected)){$('sr-version-status').textContent='The chapter changed. Select the version again.';return;}
  $('sr-version-status').textContent='Deleting version…';saveText('delete',versionIdentity(selected));
};
$('sr-version-confirm-no').onclick=()=>{cancelVersionRestore();$('sr-version-restore').focus();};
$('sr-version-confirm-yes').onclick=()=>{
  const request=pendingVersionRestore;
  const selected=chapter?.history?.find(v=>versionIdentity(v)===request?.key);
  cancelVersionRestore();
  if(!request||!selected||chapter.id!==request.chapterId||writes.has(chapter.id)||failures.has(chapter.id)||JSON.stringify(historySnapshot(chapter))!==request.current){
    $('sr-version-status').textContent='The chapter changed. Select the version again after saving.';return;
  }
  restoreChapterVersion(selected);
};
function restoreChapterVersion(selected){
  stop();const old=historySnapshot(chapter);
  chapter.text=selected.text;chapter.ranges=selected.ranges||[];chapter.previous=old;editingSession=true;
  $('text').value=chapter.text;clearUndo();refreshSentences();localWrite('time-'+chapter.id,0);cover();showResume();
  $('text').dispatchEvent(new Event('sr-writing-restored'));
  saveText('restore');refreshDraft();
}
function displayFailures(){
  $('unsaved').hidden=!failures.size;
  const list=$('unsavedList');list.replaceChildren();
  for(const [id,entry] of failures){
    const row=document.createElement('div'),label=document.createElement('strong');
    const retry=document.createElement('button'),copy=document.createElement('button');
    label.textContent=entry.label+' ';retry.textContent='Retry save';copy.textContent='Copy unsaved chapter';
    retry.disabled=!!entry.conflict;
    retry.onclick=()=>{entry.attempts=0;writeChapter(id,entry);};
    if(entry.conflict){label.textContent+=' — A newer stored draft exists. Copy your unsaved text before resolving the conflict. ';}
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(entry.content.text);copy.textContent='Copied';}
      catch{const field=document.createElement('textarea');field.readOnly=true;field.value=entry.content.text;
        field.setAttribute('aria-label','Unsaved chapter text');row.append(field);field.focus();field.select();}
    };
    row.append(label,retry,copy);list.append(row);
  }
}
// Serialize saves for each chapter and compare within the same storage transaction.
function writeChapter(id,entry){
  ++writeNumber;
  writes.set(id,entry);
  refreshHistory();
  if(activeChapterWrites.has(id))return;
  activeChapterWrites.add(id);
  let conflict=false,committed,built=null,putError=null;
  function failed(error){
    activeChapterWrites.delete(id);
    const latest=writes.get(id);
    if(!latest)return;
    // Storage is too full to add a version: save the live chapter text without a new version.
    if(!conflict&&error?.name==='QuotaExceededError'&&built?.added&&!latest.skipHistory){
      latest.skipHistory=true;latest.historySkippedForQuota=true;writeChapter(id,latest);return;
    }
    latest.conflict=conflict;
    failures.set(id,latest);displayFailures();
    $('save').textContent=(conflict?'Save conflict — copy unsaved writing.':'Chapter save failed.')+(latest.journalOk?' Recovery copy stored locally.':' Recovery copy unavailable; keep this window open.');
    if(latest.historyMode)$('sr-version-status').textContent='Version operation could not be saved.';
    refreshHistory();
    if(!conflict && ['AbortError','UnknownError'].includes(error?.name) && (latest.attempts||0)<2){
      latest.attempts=(latest.attempts||0)+1;
      setTimeout(()=>{if(writes.get(id)===latest&&!activeChapterWrites.has(id))writeChapter(id,latest);},500*latest.attempts);
    }
  }
  try{
    const tx=db.transaction('texts','readwrite'), store=tx.objectStore('texts');
    const read=store.get(id);
    $('save').textContent=entry.journalOk?'Saving…':'Saving… (recovery copy unavailable)';
    read.onsuccess=()=>{
      if(JSON.stringify(read.result)!==chapterBaselines.get(id)){
        conflict=true;tx.abort();return;
      }
      built=buildChapterRecord(read.result,entry);committed=built.record;
      try{store.put(committed,id);}catch(error){putError=error;tx.abort();}
    };
    tx.onabort=()=>failed(putError||tx.error);
    tx.oncomplete=()=>{
      activeChapterWrites.delete(id);
      chapterBaselines.set(id,JSON.stringify(committed));
      if(chapter?.id===id){chapter.history=committed.history;}
      if(failures.delete(id))displayFailures();
      // Report this version operation even if newer typing is already waiting to be saved.
      if(chapter?.id===id)reportVersionOperation(entry,built);
      const latest=writes.get(id);
      if(latest!==entry){if(latest)writeChapter(id,latest);return;}
      writes.delete(id);clearJournal(id);
      $('save').textContent=savedMessage();refreshHistory(chapter?.id===id&&entry.historyMode==='manual'&&built.added);
    };
  }catch(error){failed(error);}
}
function reportVersionOperation(entry,built){
  const status=$('sr-version-status'),quota=' Storage is full, so no new version was kept. Your chapter text was saved.';
  if(entry.historyMode==='manual'){
    status.textContent=built.added?'Version saved.':entry.historySkippedForQuota?'Version not saved.'+quota:
      built.rejected==='count'?'Version not saved: '+manualVersionLimit+' kept versions is the limit. Delete a version you no longer need, then save again. Your chapter text was saved.':
      'Version not saved: the 4 MiB version budget is full of kept versions. Delete a version you no longer need, then save again. Your chapter text was saved.';
  }else if(entry.historyMode==='restore')status.textContent='Version restored. Your replaced writing is available under Restore previous draft.'+(entry.historySkippedForQuota?quota:'');
  else if(entry.historyMode==='delete')status.textContent=built.deleted?'Version deleted.':'That version was already removed.';
  else if(entry.historySkippedForQuota)status.textContent='Automatic version skipped.'+quota;
}
function saveText(historyMode=null,deleteVersion=null){
  const content={text:chapter.text,ranges:chapter.ranges||[],previous:chapter.previous||null};
  const entry={label:book.title+' · '+chapter.title,bookTitle:book.title,chapterTitle:chapter.title,cast:book.cast||[],narrator:book.narrator,historyMode,deleteVersion,content:JSON.parse(JSON.stringify(content))};
  entry.journalOk=journalDraft(chapter.id,entry);
  if(failures.has(chapter.id)){failures.set(chapter.id,entry);displayFailures();}
  writeChapter(chapter.id,entry);
}
function refreshDraft(){ $('restoreDraft').hidden=!chapter.previous; }
$('restoreDraft').onclick=()=>{
  if(!chapter.previous || !confirm('Restore the previous draft of this chapter? The current text will become the previous draft.'))return;
  if(writes.has(chapter.id)||failures.has(chapter.id))return;
  restoreChapterVersion(chapter.previous);
};
function metadata(b){
  return {...b,chapters:b.chapters.map(({id,title})=>({id,title}))};
}
function save(target=book){
  if(!target)return null;
  const snapshot=JSON.parse(JSON.stringify(metadata(target)));
  const entry=metadataRecovery.begin(target.id,snapshot),summary={id:target.id,title:target.title};
  const index=books.findIndex(item=>item.id===target.id);
  if(index>=0)books[index]=summary;else books.push(summary);
  let tx;
  try{
    if(!db)throw Error('Storage unavailable');
    tx=db.transaction(['books','shelf'],'readwrite');
    tx.objectStore('books').put(snapshot);
    tx.objectStore('shelf').put(summary);
    reportWrite(tx,entry);
    return tx;
  }catch{
    if(tx)try{tx.abort();}catch{}
    metadataRecovery.settle(entry,false);displayMetadataFailures();
    $('save').textContent='Book settings could not be saved. Keep this reader open and retry.';
    return null;
  }
}
let preparationTimer;
function backgroundPreparation(active){
  if(!window.StoryPreparation)return;
  StoryPreparation.onmessage=e=>{if(generating)$('hint').textContent=e.data;};
  try{StoryPreparation.postMessage(active?'start':'stop');}catch{}
}
function endPreparation(){
  clearInterval(preparationTimer);
  $('preparation').hidden=true;
  backgroundPreparation(false);
}
function stop(reason='other'){
  if(generating||url||activeProgressive)noteNarration('stop',{reason,generating,progressive:!!activeProgressive?.started});
  if(generating)endPreparation();
  stopPreview();activeRecording=null;activeSignature=null;
  checkpoint();
  if(activeProgressive){activeProgressive.dispose();activeProgressive=null;announceNarration('stopped',null);}
  playingChapter=null;
  sequence++;probe++;generating=false;$('hint').textContent='';cancelMetadataWait();
  parallelRun?.abort();parallelRun=null;
  if(worker){worker.terminate();worker=null;}
  audio.onended=null;audio.pause();audio.removeAttribute('src');audio.load();
  if(url) URL.revokeObjectURL(url);url=null;readyKey='';status('Ready to listen');$('play').textContent='Read aloud';
}
function chapterContent(stored){
  return typeof stored==='string'?{text:stored,ranges:[]}:(stored||{text:'',ranges:[]});
}
let lastPlayed=null, probe=0;
function lastStory(){
  if(!lastPlayed || (book.id===lastPlayed.book && chapter.id===lastPlayed.chapter))
    return {book:book.id,chapter:chapter.id,title:book.title,heading:chapter.title,colour:book.colour,image:book.image,empty:!chapter.text.trim()};
  return lastPlayed;
}
// Only bounded, complete raster data URLs may be used for local covers.
function validStoryCover(value){
  if(typeof value!=='string'||value.length>8*1024*1024)return false;
  const match=/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value);
  if(!match||match[0]!==value||match[1].length%4!==0)return false;
  // Reject invalid padding and empty payloads without decoding into a second buffer.
  const padding=match[1].endsWith('==')?2:match[1].endsWith('=')?1:0;
  return match[1].length-padding>=2;
}
function cover(){
  if(lastPlayed?.book===book.id){
    Object.assign(lastPlayed,{title:book.title,colour:book.colour,image:book.image});
    if(lastPlayed.chapter===chapter.id){lastPlayed.heading=chapter.title;lastPlayed.empty=!chapter.text.trim();}
  }
  const story=lastStory();
  $('lastBook').textContent=story.title+' · '+story.heading;
  $('resume').textContent=story.empty?'Write your first lines':'Resume '+story.heading+' at '+clock(savedSeconds(story.chapter));
  const seconds=Math.floor(savedSeconds(story.chapter));
  $('resume').setAttribute('aria-label',story.empty?'Write your first lines':'Resume '+story.heading+' at '+clock(seconds)+', '+story.title+', '+Math.floor(seconds/60)+' minutes '+seconds%60+' seconds');
  $('cover').textContent=story.title;
  $('cover').style.backgroundColor=story.colour;
  $('cover').style.backgroundImage=validStoryCover(story.image)?'url("'+story.image+'")':'';
  $('cover').style.backgroundSize='cover';
}
function rememberPlaying(){
  lastPlayed={book:book.id,chapter:chapter.id,title:book.title,heading:chapter.title,colour:book.colour,image:book.image};
  localWrite('lastPlayed',{book:book.id,chapter:chapter.id});
  cover();
}
function view(edit){
  if(!edit)stopPreview();
  applyPrefs();
  $('edit').hidden=!edit;$('listen').hidden=edit;
  $('editTab').setAttribute('aria-pressed',String(edit));$('listenTab').setAttribute('aria-pressed',String(!edit));
  if(!edit)void checkReady();
  document.dispatchEvent(new CustomEvent('sr-reader-view',{detail:edit?'write':'listen'}));
}
$('editTab').onclick=()=>view(true);
$('listenTab').onclick=()=>view(false);
$('resume').onclick=async()=>{
  const story=lastStory();
  if(story.empty){view(true);$('text').focus();return;}
  if(book.id!==story.book||chapter.id!==story.chapter)await selectBook(story.book,story.chapter);
  if(book.id!==story.book||chapter.id!==story.chapter)return;
  view(false);
  if(!generating && audio.paused)await read();
};
function refreshChapterOrderControls(){
  const index=book&&chapter?book.chapters.findIndex(c=>c.id===chapter.id):-1;
  $('sr-chapter-earlier').disabled=index<=0;
  $('sr-chapter-later').disabled=index<0||index>=book.chapters.length-1;
  $('sr-chapter-retry').hidden=!book||!failedMetadata.has(book.id);
}
function show(){
  editingSession=false;refreshDraft();$('sr-version-status').textContent='';historySelection=null;cancelVersionRestore();refreshHistory();$('save').textContent=savedMessage();
  clearUndo();
  stop();$('books').replaceChildren(...books.map(b=>new Option(b.title||'Untitled book',b.id)));
  $('chapters').replaceChildren(...book.chapters.map((c,i)=>new Option((i+1)+' · '+c.title,c.id)));
  $('books').value=book.id;$('chapters').value=chapter.id;$('title').value=book.title;
  $('heading').value=chapter.title;$('text').value=chapter.text;$('colour').value=book.colour;cover();
  ensureDeviceOption($('voice'),book.narrator);
  $('voice').value=book.narrator||'af_heart';
  $('speed').value=book.speed||'1';
  localWrite('chapter-'+book.id,chapter.id);
  localWrite('selection',{book:book.id,chapter:chapter.id});
  $('editChapters').replaceChildren(...Array.from($('chapters').options,o=>new Option(o.text,o.value)));$('editChapters').value=chapter.id;$('sr-chapter-status').textContent='';refreshChapterOrderControls();drawCast();applyPrefs();refreshSentences(); showResume();void showDownload();if(!$('listen').hidden)void checkReady();
  $('sr-find-status').textContent='';$('sr-writing-book-status').textContent='';$('sr-goal-status').textContent='';refreshWritingTools(true);
  document.dispatchEvent(new Event('sr-library-selection'));
}
async function selectBook(id,preferred){
  const token=++switching;
  stop('book-switch');
  const stored=await result(db.transaction('books').objectStore('books').get(id));
  if(token!==switching)return;
  const recovery=metadataRecovery.entries.get(id);
  const next=recovery?JSON.parse(JSON.stringify(recovery.snapshot)):stored;
  if(!next)return;
  const choice=next.chapters.find(c=>c.id===(preferred||localRead('chapter-'+id,'')))||next.chapters[0];
  if(!choice)return;
  const text=await result(db.transaction('texts').objectStore('texts').get(choice.id));
  if(token!==switching)return;
  if(!writes.has(choice.id))chapterBaselines.set(choice.id,JSON.stringify(text));
  book=next; chapter={...choice,...chapterContent(text),...chapterContent(writes.get(choice.id)?.content||text)}; show();
}
async function selectChapter(id){
  const token=++switching;
  stop('chapter-switch');
  const choice=book.chapters.find(c=>c.id===id);
  const text=await result(db.transaction('texts').objectStore('texts').get(id));
  if(token!==switching)return false;
  if(!writes.has(choice.id))chapterBaselines.set(choice.id,JSON.stringify(text));
  chapter={...choice,...chapterContent(text),...chapterContent(writes.get(choice.id)?.content||text)};show();return true;
}
function startBook(){
  ++switching;
  book=newBook();chapter=book.chapters[0];save();show();
}
async function init(){
  const req=indexedDB.open('story-radio-native',3);
  req.onupgradeneeded=event=>{
    req.result.createObjectStore('downloads');req.result.createObjectStore('pieces');
    if(event.oldVersion>=2)return;
    const tx=req.transaction;
    const records=event.oldVersion ? tx.objectStore('books') : req.result.createObjectStore('books',{keyPath:'id'});
    const shelf=req.result.createObjectStore('shelf',{keyPath:'id'});
    const texts=req.result.createObjectStore('texts');
    req.result.createObjectStore('recordings');
    const scan=records.openCursor();
    scan.onsuccess=()=>{
      const cursor=scan.result;if(!cursor)return;
      const old=cursor.value;
      for(const c of old.chapters)texts.put(c.text||'',c.id);
      old.speed||=localRead('speed','1');
      cursor.update(metadata(old));
      shelf.put({id:old.id,title:old.title});
      cursor.continue();
    };
  };
  db=await result(req);
  db.onversionchange=()=>db.close();
  if(window.caches) void caches.delete('radio-local-recordings-v1').catch(()=>{});
  books=await result(db.transaction('shelf').objectStore('shelf').getAll());
  if(!books.length){startBook();return;}
  const played=localRead('lastPlayed',{});
  if(played.book){
    const b=await result(db.transaction('books').objectStore('books').get(played.book));
    const c=b?.chapters.find(c=>c.id===played.chapter);
    if(c)lastPlayed={...played,title:b.title,heading:c.title,image:b.image,colour:b.colour};
  }
  const last=localRead('selection',{});
  const first=books.find(b=>b.id===last.book)||books[0];
  await selectBook(first.id,first.id===last.book?last.chapter:null);
}
$('newBook').onclick=()=>{startBook();view(true);$('title').focus();};
$('sr-writing-new-book').onclick=()=>{
  if(libraryBusy()||pendingLibrarySaves()){$('sr-writing-book-status').textContent='Finish saving or recover unsaved writing before starting a new book.';return;}
  $('newBook').click();
};
$('sr-open-history').onclick=()=>{const panel=$('sr-history');panel.open=true;panel.querySelector('summary').focus();panel.scrollIntoView({block:'nearest'});};
$('editChapters').onchange=()=>selectChapter($('editChapters').value);
$('books').onchange=()=>selectBook($('books').value);
$('chapters').onchange=()=>selectChapter($('chapters').value);
$('add').onclick=()=>{++switching;chapter=chapterEntry(book.chapters.length+1);book.chapters.push({id:chapter.id,title:chapter.title});save();show();};
function saveChapterOrder(target){
  const current=()=>book===target;
  try{
    const tx=save(target);
    if(!tx)throw Error("Storage unavailable");
    if(current())$('sr-chapter-status').textContent='Saving chapter order…';
    tx.addEventListener('complete',()=>{if(current()){if(!metadataWrites&&!failedMetadata.has(target.id))$('sr-chapter-status').textContent='Chapter order saved.';refreshChapterOrderControls();}},{once:true});
    tx.addEventListener('abort',()=>{if(current()){$('sr-chapter-status').textContent='Order could not be saved. Retry before closing the reader.';refreshChapterOrderControls();}},{once:true});
  }catch{
    if(current()){$('sr-chapter-status').textContent='Order could not be saved. Retry before closing the reader.';refreshChapterOrderControls();}
  }
}
function changeChapterOrder(direction){
  if(!db||!book||!chapter)return;
  const ordered=reorderStoryChapters(book.chapters,chapter.id,direction);
  if(!ordered)return;
  book.chapters=ordered;
  for(const id of ['chapters','editChapters']){
    const field=$(id);field.replaceChildren(...ordered.map((c,i)=>new Option((i+1)+' · '+c.title,c.id)));field.value=chapter.id;
  }
  refreshChapterOrderControls();
  saveChapterOrder(book);
}
$('sr-chapter-earlier').onclick=()=>changeChapterOrder(-1);
$('sr-chapter-later').onclick=()=>changeChapterOrder(1);
$('sr-chapter-retry').onclick=()=>{if(db&&book)saveChapterOrder(book);};
$('title').oninput=()=>{book.title=$('title').value;$('books').selectedOptions[0].text=book.title;cover();save();};
$('heading').oninput=()=>{chapter.title=$('heading').value;book.chapters.find(c=>c.id===chapter.id).title=chapter.title;$('chapters').selectedOptions[0].text=chapter.title;$('editChapters').selectedOptions[0].text=chapter.title;cover();save();};
function shiftWritingRanges(ranges,start,end,shift){
  return ranges.flatMap(r=>{
    if(r.end<=start)return [r];
    if(r.start>=end)return [{...r,start:r.start+shift,end:r.end+shift}];
    // An edit within one line inherits that speaker. Across speakers only
    // keep the original, untouched portions on either side of the edit.
    if(r.start<=start && end<=r.end){
      return r.end+shift>r.start?[{...r,end:r.end+shift}]:[];
    }
    if(r.start<start)return [{...r,end:start}];
    if(r.end>end)return [{...r,start:end+shift,end:r.end+shift}];
    return [];
  });
}
function writingMatches(){
  const q=$('sr-find-query').value;if(!q||!chapter)return [];
  const matches=[];let i=0;
  while((i=chapter.text.indexOf(q,i))!==-1){matches.push(i);i+=q.length;}
  return matches;
}
function refreshWritingTools(resetGoal=false){
  if(!chapter)return;
  const text=chapter.text,wordCount=typeof countStoryWords==='function'?countStoryWords(text):text.trim().split(/\s+/).filter(Boolean).length;
  $('sr-word-count').textContent=wordCount.toLocaleString()+' '+(wordCount===1?'word':'words');
  $('sr-char-count').textContent=text.length.toLocaleString()+' characters';
  const stored=localRead('writing-goal-'+chapter.id,0),goal=Number.isInteger(stored)&&stored>0&&stored<=1000000?stored:0;
  if(resetGoal===true)$('sr-writing-goal').value=goal||'';
  const percent=goal?wordCount/goal*100:0;
  const percentLabel=percent>0&&percent<0.01?'<0.01':percent.toLocaleString(undefined,{maximumFractionDigits:2});
  $('sr-goal-progress').textContent=goal?wordCount.toLocaleString()+' / '+goal.toLocaleString()+' words ('+percentLabel+'%)':'No chapter word goal set.';
  const bar=$('sr-goal-bar');bar.hidden=!goal;bar.max=goal||1;bar.value=Math.min(wordCount,goal||1);
  $('sr-goal-remaining').textContent=goal?(wordCount>=goal?'Goal reached!':(goal-wordCount).toLocaleString()+' words remaining'):'';
}
function nextWritingMatch(){
  const q=$('sr-find-query').value,matches=writingMatches(),field=$('text');
  if(!matches.length){$('sr-find-status').textContent=q?'No matches.':'Enter text to find.';return;}
  const i=matches.find(x=>x>=field.selectionEnd)??matches[0];
  field.focus();field.setSelectionRange(i,i+q.length);
  $('sr-find-status').textContent='Match '+(matches.indexOf(i)+1)+' of '+matches.length+'.';
}
function replaceWritingMatches(all){
  if(!chapter)return;
  const q=$('sr-find-query').value,replacement=$('sr-replace-text').value,matches=writingMatches(),field=$('text');
  if(!matches.length){$('sr-find-status').textContent=q?'No matches.':'Enter text to find.';return;}
  let positions=matches;
  if(!all){
    const selected=matches.includes(field.selectionStart)&&field.selectionEnd===field.selectionStart+q.length;
    if(!selected){nextWritingMatch();return;}
    positions=[field.selectionStart];
  }else if(!confirm('Replace '+matches.length+' matching occurrence(s) in this chapter?'))return;
  if(q===replacement){$('sr-find-status').textContent='Find and replacement text are identical.';return;}
  stop();
  chapter.previous=historySnapshot(chapter);
  let text=chapter.text,ranges=chapter.ranges||[];
  // Apply from the end so earlier offsets stay stable; unchanged dialogue is preserved.
  for(const i of positions.slice().reverse()){
    ranges=shiftWritingRanges(ranges,i,i+q.length,replacement.length-q.length);
    text=text.slice(0,i)+replacement+text.slice(i+q.length);
  }
  chapter.text=text;chapter.ranges=ranges;editingSession=true;field.value=text;
  localWrite('time-'+chapter.id,0);saveText('restore');refreshDraft();clearUndo();refreshSentences();cover();showResume();
  field.dispatchEvent(new Event('sr-writing-restored'));refreshWritingTools();
  $('sr-find-status').textContent='Replaced '+positions.length+' occurrence(s). Previous draft retained.';
}
$('sr-find-next').onclick=nextWritingMatch;
$('sr-replace-one').onclick=()=>replaceWritingMatches(false);
$('sr-replace-all').onclick=()=>replaceWritingMatches(true);
$('sr-find-query').oninput=()=>{$('sr-find-status').textContent=writingMatches().length+' match(es).';};
function applyWritingGoal(){
  if(!chapter)return;
  const raw=$('sr-writing-goal').value.trim(),n=raw===''?0:Number(raw);
  if((raw!==''&&!/^\d+$/.test(raw))||!Number.isInteger(n)||n<0||n>1000000){$('sr-goal-status').textContent='Enter a whole number between 0 and 1,000,000.';return;}
  if(localWrite('writing-goal-'+chapter.id,n)){
    refreshWritingTools(true);$('sr-goal-status').textContent=n?'Goal saved: '+n.toLocaleString()+' words.':'Goal cleared.';
  }else $('sr-goal-status').textContent='Goal could not be saved on this device.';
}
$('sr-apply-goal').onclick=applyWritingGoal;
$('sr-writing-goal').oninput=()=>{$('sr-goal-status').textContent='Press Set goal to apply.';};
$('sr-writing-goal').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyWritingGoal();}};
function setWritingFocus(active){
  $('sr-main').classList.toggle('sr-focus-mode',active);$('sr-focus-toggle').setAttribute('aria-pressed',String(active));
  $('sr-focus-toggle').textContent=active?'Exit focus mode':'Focus mode';
  if(active)$('text').focus();else $('sr-focus-toggle').focus();
}
$('sr-focus-toggle').onclick=()=>setWritingFocus($('sr-focus-toggle').getAttribute('aria-pressed')!=='true');
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('sr-main').dataset.srCurrent==='write'&&$('sr-focus-toggle').getAttribute('aria-pressed')==='true'){event.preventDefault();setWritingFocus(false);}});
$('text').addEventListener('sr-writing-restored',refreshWritingTools);
$('text').oninput=event=>{stop('editing');const old=chapter.text,next=$('text').value;
  let start=0,tail=0;
  while(start<Math.min(old.length,next.length)&&old[start]===next[start])start++;
  while(tail<Math.min(old.length,next.length)-start&&old[old.length-1-tail]===next[next.length-1-tail])tail++;
  const removed=old.length-start-tail;
  if(old && old!==next && (!editingSession || event?.inputType==='insertFromPaste' || (removed>1 && removed>=old.length/2))){
    chapter.previous={text:old,ranges:chapter.ranges||[]};
  }
  editingSession=true;refreshDraft();
  const shift=next.length-old.length;
  const end=old.length-tail;
  chapter.ranges=shiftWritingRanges(chapter.ranges||[],start,end,shift);
  if(!next.trim() || (old && removed===old.length))localWrite('time-'+chapter.id,0);
  chapter.text=next;saveText();refreshWritingTools();if(event?.inputType==='insertFromPaste')warmNarrator();clearUndo();refreshSentences();cover();showResume();};
$('colour').oninput=()=>{book.colour=$('colour').value;book.image='';cover();save();};
$('photo').onchange=async e=>{
  const target=book,file=e.target.files[0];if(!file)return;
  const pic=await createImageBitmap(file),c=document.createElement('canvas'),k=Math.min(1,800/Math.max(pic.width,pic.height));
  c.width=Math.max(1,Math.round(pic.width*k));c.height=Math.max(1,Math.round(pic.height*k));c.getContext('2d').drawImage(pic,0,0,c.width,c.height);pic.close();
  target.image=c.toDataURL('image/jpeg',.82);if(target===book)cover();save(target);
};
const sentenceSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null;
function units(text){
  const result=[];
  for(const p of text.trim().split(/\n\s*\n/u)){
    let group='';
    const sentences=sentenceSegmenter?Array.from(sentenceSegmenter.segment(p),s=>s.segment):[p];
    for(let s of sentences){
      if(group.length+s.length>320 && group.trim()){result.push([group.trim(),.24]);group='';}
      while(s.length>320){
        const head=s.slice(0,320),space=head.search(/\s+\S*$/u),n=space>0?space:head.length-Number(/[\uD800-\uDBFF]$/u.test(head));
        result.push([s.slice(0,n),.04]);s=s.slice(n).trimStart();
      }group+=s;
    }
    if(group.trim())result.push([group.trim(),.42]);
  }return result;
}
function wave(parts,hz){
  const bytes=parts.reduce((n,p)=>n+p.size,0),buf=new ArrayBuffer(44),v=new DataView(buf);
  if(bytes>0xffffffff-36)throw Error('Chapter is too large for a WAV file.');
  const tag=(i,s)=>[...s].forEach((c,k)=>v.setUint8(i+k,c.charCodeAt(0)));
  tag(0,'RIFF');v.setUint32(4,36+bytes,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,hz,true);v.setUint32(28,hz*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,bytes,true);return new Blob([buf,...parts],{type:'audio/wav'});
}
function spokenGroups(){
  const groups=[],ranges=chapter.ranges||[],narrator=$('voice').value;
  let start=0,firstRange=0;
  function append(end){
    const local=[];
    while(firstRange<ranges.length && ranges[firstRange].end<=start)firstRange++;
    for(let i=firstRange;i<ranges.length && ranges[i].start<end;i++){
      const r=ranges[i];
      local.push({...r,start:Math.max(start,r.start)-start,end:Math.min(end,r.end)-start});
    }
    for(const [line,pause,voice] of castUnits(chapter.text.slice(start,end),narrator,book.cast||[],local)){
      groups.push([line,pause,effectiveVoice(voice)]);
    }
  }
  // Split before casting so a break can follow dialogue or fall inside a range.
  for(const match of chapter.text.matchAll(/^[ \t]*(?:\*{3,}|-{3,}|_{3,}|\* +\* +\*)[ \t]*\r?$/gm)){
    append(match.index);
    if(groups.length)groups[groups.length-1][1]=1.5;
    start=match.index+match[0].length;
  }
  append(chapter.text.length);
  return groups;
}
async function recordingHash(groups,allowDevice=false){
    // Engine-owned speaker settings can change without exposing a voice ID.
    if(!allowDevice && groups.some(group=>group[2].startsWith('android:')))return null;
    const signature=JSON.stringify(groups);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature))),b=>b.toString(16).padStart(2,'0')).join('');
}
function usableRecording(audio){
  return audio instanceof Blob && audio.size>44;
}
async function checkReady(){
  if(!chapter||generating||url||!chapter.text.trim())return;
  const token=++probe;
  try{
    if(offlineAndroid && localRead('keep-'+chapter.id,false)){
      const id=chapter.id,signature=await recordingHash(spokenGroups(),true);
      const entry=await result(db.transaction('downloads').objectStore('downloads').get(id));
      if(token!==probe)return;
      if(entry?.signature===signature){status('Ready to play');return;}
    }
    const store=db.transaction('recordings').objectStore('recordings');
    const recent=await result(store.get('recent'));
    if(token!==probe || !recent?.hash || !usableRecording(recent.audio))return;
    const hash=await recordingHash(spokenGroups());
    if(token===probe && recent.hash===hash)status('Ready to play');
  }catch{}
}
// Keep a small session-only cache of bundled speech. Paragraph pauses are
// applied separately so identical words can be reused in different positions.
const recentSpeech=new Map();
let recentSpeechBytes=0;
function cacheSpeech(key,clip){
  const limit=6*1024*1024,cost=clip.pcm.size+key.length*2+128;
  if(cost>limit)return;
  // Replacing an entry releases its cost first.
  const old=recentSpeech.get(key);
  if(old){recentSpeechBytes-=old.cost;recentSpeech.delete(key);}
  while(recentSpeech.size&&(recentSpeechBytes+cost>limit || recentSpeech.size>=128)){
    const oldest=recentSpeech.keys().next().value;
    recentSpeechBytes-=recentSpeech.get(oldest).cost;recentSpeech.delete(oldest);
  }
  recentSpeech.set(key,{...clip,cost});recentSpeechBytes+=cost;
}
function makeSpeechClip(data){
  const samples=data.samples,pcm=new Int16Array(samples.length);
  let first=samples.length,last=0;
  for(let i=0;i<samples.length;i++){
    const value=Math.round(32767*Math.max(-1,Math.min(1,samples[i])));
    pcm[i]=value;
    if(Math.abs(value)>=16){if(i<first)first=i;last=i+1;}
  }
  if(first===samples.length)last=first;
  return {hz:data.hz,pcm:new Blob([pcm.subarray(Math.max(0,first-300),Math.min(pcm.length,last+300))])};
}
async function renderSpeech(line,voice,ticket){
  const key=voice.startsWith('android:')?null:JSON.stringify([voice,line]);
  if(key && recentSpeech.has(key)){
    const clip=recentSpeech.get(key);recentSpeech.delete(key);recentSpeech.set(key,clip);
    return clip;
  }
  worker ||= createSpeechWorker();
  const data=await new Promise((ok,no)=>{
    worker.onmessage=e=>e.data.error?no(Error(e.data.error)):ok(e.data);
    worker.onerror=e=>no(Error(e.message||'Voice engine failed'));
    worker.postMessage({voice,text:line});
  });
  if(ticket!==sequence)return null;
  const clip=data.pcm?{hz:data.hz,pcm:new Blob([data.pcm])}:makeSpeechClip(data);
  if(key)cacheSpeech(key,clip);
  return clip;
}
// Experimental two-engine preparation: desktop only, off by default (Listen → Playback options).
// Groups render on two bundled voice engines and StoryNarrationPool delivers them in chapter order,
// so the pauses, the clip cache keys and the final recording are the same as with one engine.
// Eligibility is not a free-memory measurement: the option is offered only on the Windows app or a
// positively identified desktop browser with 4 or more cores. Unknown and mobile platforms stay on one engine.
function desktopBrowser(){
  const touchMac=()=>navigator.maxTouchPoints>1; // iPadOS in desktop mode reports a Mac
  const data=navigator.userAgentData;
  if(data&&typeof data.mobile==='boolean'){
    // Only an explicit desktop platform counts; an empty or unknown platform stays on one engine.
    if(data.mobile||!['Windows','macOS','Linux','Chrome OS','ChromeOS'].includes(data.platform))return false;
    return !(data.platform==='macOS'&&touchMac());
  }
  const ua=navigator.userAgent||'';
  if(/Android|iPhone|iPad|iPod|Mobile/i.test(ua))return false;
  if(/Macintosh/.test(ua)&&touchMac())return false;
  return /Windows NT|Macintosh|X11|CrOS/.test(ua);
}
function parallelOffered(){
  if(offlineAndroid||window.StorySpeech||!window.StoryNarrationPool)return false;
  if(self.crossOriginIsolated!==true||(navigator.hardwareConcurrency||0)<4)return false;
  return !!window.srWindowsAuthOpen||desktopBrowser();
}
function parallelEnabled(){return parallelOffered()&&localRead('parallel-narration',false)===true;}
let parallelRun=null; // AbortController of the current two-engine preparation
let parallelGroupTimeoutMs=300000; // a group taking longer retires its engine (tests shorten it)
// One bundled voice worker with a request/response interface. "?pair" caps it at 2 threads, so two
// engines never use more threads than one engine would on a large machine. Tests replace this function.
function createParallelEngine(){
  const w=new Worker('voice-worker.js?pair',{type:'module'});let pending=null;
  const e={closed:false,
    call(message){return new Promise((ok,no)=>{
      if(e.closed)return no(Error('Voice engine stopped'));
      pending={ok,no};
      w.onmessage=ev=>{const p=pending;pending=null;if(!p)return;ev.data.error?p.no(Error(ev.data.error)):p.ok(ev.data);};
      w.onerror=ev=>{const p=pending;pending=null;e.close();p?.no(Error(ev.message||'Voice engine failed'));};
      w.postMessage(message);
    });},
    close(){if(e.closed)return;e.closed=true;w.terminate();const p=pending;pending=null;p?.no(Error('Voice engine stopped'));}
  };
  return e;
}
// Same cache keys and clip format as renderSpeech. An aborted signal (cancel, time-out, failed run)
// closes the engine. A line already rendering on the other engine is awaited, not rendered twice.
async function renderOnEngine({engine,ready},line,voice,signal,inflight){
  const key=JSON.stringify([voice,line]);
  if(recentSpeech.has(key)){const clip=recentSpeech.get(key);recentSpeech.delete(key);recentSpeech.set(key,clip);return {clip,cached:true};}
  if(signal.aborted)throw Error('Cancelled');
  const stopEngine=()=>engine.close();
  signal.addEventListener('abort',stopEngine,{once:true});
  // Settles as soon as this render is aborted, even if the work it waits on never settles.
  const aborted=new Promise((_,no)=>signal.addEventListener('abort',()=>no(Error('Cancelled')),{once:true}));
  aborted.catch(()=>{});
  try{
  const pending=inflight.get(key);
  if(pending){
    try{const clip=await Promise.race([pending,aborted]);if(!signal.aborted)return {clip,cached:true};}catch{/* render it here instead */}
    if(signal.aborted)throw Error('Cancelled');
  }
  const work=(async()=>{
    await ready;
    if(signal.aborted)throw Error('Cancelled');
    const data=await engine.call({voice:effectiveVoice(voice),text:line,compact:true});
    if(signal.aborted)throw Error('Cancelled'); // no cache write for a cancelled run
    return data.pcm?{hz:data.hz,pcm:new Blob([data.pcm])}:makeSpeechClip(data);
  })();
  inflight.set(key,work);
  try{
    const clip=await Promise.race([work,aborted]);
    if(signal.aborted)throw Error('Cancelled');
    try{cacheSpeech(key,clip);}catch{/* the optional clip cache never stops narration */}
    return {clip,cached:false};
  }finally{
    if(inflight.get(key)===work)inflight.delete(key);
  }
  }finally{signal.removeEventListener('abort',stopEngine);}
}
// Experimental progressive narration, off by default (Listen → Playback options). While a chapter is
// generated, prepared groups play in bounded segments through the same <audio> element. When generation
// finishes, playback hands over to the unchanged full-chapter recording at the same chapter position.
function progressiveEnabled(){return localRead('progressive-narration',false)===true;}
// Local narration diagnostics for testers: event names, counts, timings and settings only.
// Never chapter text, titles, names or account data. Kept in memory for this window, never sent anywhere.
const narrationLog=[],narrationLogStart=performance.now();
function noteNarration(event,data={}){
  narrationLog.push({t:Math.round(performance.now()-narrationLogStart),event,...data});
  if(narrationLog.length>300)narrationLog.splice(0,narrationLog.length-300);
}
function narrationDiagnostics(){
  const host=window.srWindowsAuthOpen?'windows-launcher':offlineAndroid?'android':'browser';
  return JSON.stringify({kind:'story-radio-narration-diagnostics',version:1,host,progressive:progressiveEnabled(),parallel:parallelEnabled(),
    cores:navigator.hardwareConcurrency||null,events:narrationLog},null,1);
}
window.srNarrationDiagnostics=narrationDiagnostics;
let activeProgressive=null;
function narrationTime(){return activeProgressive?.started?activeProgressive.time():null;}
function narrationSeek(t){if(!activeProgressive?.started)return false;activeProgressive.seek(t);return true;}
function narrationRatio(){return activeProgressive?.started?activeProgressive.ratio():null;}
function announceNarration(state,p=activeProgressive){
  document.dispatchEvent(new CustomEvent('sr-narration-state',{detail:{state,chapterTime:p?.started?p.time():null,
    preparedSeconds:p?p.preparedSeconds():0,estimatedTotalSeconds:null}}));
}
// One metadata wait at a time for the shared <audio> element: a newer wait, stop() or a new generation
// resolves an older one as 'stale', so no load is left waiting on handlers that will never run.
let pendingMetadata=null;
function cancelMetadataWait(){if(pendingMetadata)pendingMetadata();}
function waitForMetadata(){
  cancelMetadataWait();
  return new Promise(resolve=>{
    const done=r=>{audio.removeEventListener('loadedmetadata',ready);audio.removeEventListener('error',failed);if(pendingMetadata===cancel)pendingMetadata=null;resolve(r);};
    const ready=()=>done('ready'),failed=()=>done('error'),cancel=()=>done('stale');
    pendingMetadata=cancel;audio.addEventListener('loadedmetadata',ready);audio.addEventListener('error',failed);
    if(audio.readyState>=1)ready();
  });
}
function pauseNarration(){
  // A voice preview pauses progressive playback through the controller, so it does not resume by itself.
  if(!activeProgressive?.started||!activeProgressive.want)return false;
  activeProgressive.toggle();return true;
}
function createProgressive({ticket,groups,rateInfo,attach}){
  const N=StoryNarration,total=groups.length,chars=groups.map(g=>g[0].length),pauses=groups.map(g=>g[1]);
  const totalChars=chars.reduce((a,b)=>a+b,0);
  const p={started:false,complete:false,failed:false,want:false,buffering:false,loading:false,handedOff:false,target:0,
    hz:0,clips:[],samples:[],layout:[],seg:null,segUrl:null,loadToken:0,pending:null,lastTime:0,recording:null,peakSegmentBytes:0};
  // owned: this controller belongs to the current generation. live: it also still drives the audio element.
  const owned=()=>ticket===sequence&&activeProgressive===p;
  const live=()=>owned()&&!p.handedOff;
  p.preparedSeconds=()=>p.layout.length?p.layout[p.layout.length-1].pauseEnd/p.hz:0;
  p.time=()=>{
    if(p.handedOff)return p.target;
    if(p.seg&&!p.buffering&&!p.loading&&audio.readyState>=1)return p.seg.startSample/p.hz+audio.currentTime;
    return p.pending??p.lastTime;
  };
  p.ratio=()=>{
    const t=p.time(),i=N.locate(p.layout,p.hz,t);if(i<0||!totalChars)return null;
    const g=p.layout[i],before=chars.slice(0,i).reduce((a,b)=>a+b,0);
    const within=Math.min(1,Math.max(0,(t*p.hz-g.start)/Math.max(1,g.end-g.start)));
    return (before+within*chars[i])/totalChars;
  };
  function decision(at){
    const ready=p.layout.length,readyChars=chars.slice(0,ready).reduce((a,b)=>a+b,0);
    const {msPerChar,measured}=rateInfo();
    const state={complete:p.complete,bufferedSeconds:Math.max(0,p.preparedSeconds()-at),
      remainingChars:totalChars-readyChars,nextGroupChars:chars[ready]||0,msPerChar,measuredThisRun:measured,
      audioSecondsPerChar:readyChars?p.preparedSeconds()/readyChars:0,rate:Number($('speed').value)||1};
    // slow: preparing one character takes longer than playing it at the current speed.
    const slow=msPerChar>0&&state.audioSecondsPerChar>0&&msPerChar/1000>state.audioSecondsPerChar/state.rate;
    return {...N.adaptiveDecision(state),state,slow};
  }
  function showState(){
    if(!p.want){
      status(p.failed?'Paused. The full chapter is still preparing.':'Paused while the chapter prepares');
      $('play').textContent='Resume';announceNarration('paused',p);
    }else if(p.buffering){
      status(p.failed?'Preparing the full chapter. Listening continues from the same place when it is ready.':'Buffering · preparing the next part of '+chapter.title);
      $('play').textContent='Pause';announceNarration('buffering',p);
    }
  }
  // Every load, seek, fallback and handover invalidates earlier loads and their pending waits.
  function invalidate(){p.loadToken++;cancelMetadataWait();}
  // Stop audible segment playback and release the segment.
  function detach(){
    p.seg=null;p.loading=false;audio.onended=null;audio.onerror=null;
    if(p.segUrl){
      if(audio.getAttribute('src')===p.segUrl){audio.pause();audio.removeAttribute('src');audio.load();}
      URL.revokeObjectURL(p.segUrl);p.segUrl=null;
    }
  }
  function setBuffering(t){
    invalidate();detach();noteNarration('buffering',{at:Math.round(t)});
    p.buffering=true;p.pending=t;p.lastTime=t;showState();
  }
  function play(token){
    audio.play().catch(e=>{
      // A superseded load, a later pause or a newer source rejects with AbortError: not a failure.
      if(!live()||token!==p.loadToken||e?.name==='AbortError')return;
      noteNarration('play-rejected',{name:e?.name||'Error',path:'segment'});
      p.want=false;status(e?.name==='NotAllowedError'?'Tap Play to start listening.':'Playback paused.');
      $('play').textContent='Resume';announceNarration('paused',p);
    });
  }
  async function playFrom(t){
    t=Math.max(0,t);
    const i=N.locate(p.layout,p.hz,t);
    if(i<0){setBuffering(t);return;}
    invalidate();
    const token=p.loadToken,range=N.segmentRange(p.layout,p.hz,i),parts=[];
    for(let k=range.from;k<range.to;k++){
      parts.push(p.clips[k]);
      if(k+1<total)parts.push(new Blob([new Int16Array(p.layout[k].pauseEnd-p.layout[k].end)]));
    }
    const blob=wave(parts,p.hz),next=URL.createObjectURL(blob),old=p.segUrl;
    p.peakSegmentBytes=Math.max(p.peakSegmentBytes,blob.size);
    p.loading=true;p.buffering=false;p.pending=null;p.lastTime=t;p.seg=range;p.segUrl=next;
    audio.onended=()=>segmentEnded(token);audio.onerror=null;audio.src=next;
    if(old)URL.revokeObjectURL(old); // The element no longer refers to the previous segment.
    const loaded=await waitForMetadata();
    if(loaded==='stale'||!live()||token!==p.loadToken)return;
    if(loaded==='error'){fallback(t);return;}
    // A later decoding or source error falls back from the current position.
    audio.onerror=()=>{if(live()&&token===p.loadToken)fallback(p.time());};
    audio.currentTime=Math.max(0,t-range.startSample/p.hz);audio.playbackRate=Number($('speed').value);
    p.loading=false;
    if(p.want)play(token);else showState();
  }
  function segmentEnded(token){
    if(!live()||token!==p.loadToken||!p.seg)return;
    const end=p.seg.endSample/p.hz;p.lastTime=end;
    if(p.complete)handoff(end,p.seg.to===total);
    else if(p.seg.to<p.layout.length)void playFrom(end);
    else setBuffering(end);
  }
  function fallback(t){
    invalidate();detach();noteNarration('fallback',{at:Math.round(t)});
    p.failed=true;p.buffering=true;p.pending=t;p.lastTime=t;showState();
    if(p.complete)handoff(t);
  }
  // natural: the last segment played to the end of the chapter. A seek during the handover clears it,
  // and attach() applies the latest target and pause intent once the recording is ready.
  function handoff(t,natural=false){
    if(!live())return;
    invalidate();noteNarration('handoff',{at:Math.round(t),natural,want:p.want});
    const old=p.segUrl;p.segUrl=null;p.seg=null;p.loading=false;p.buffering=false;audio.onended=null;audio.onerror=null;
    p.handedOff=true;p.target=t;p.natural=natural;p.pending=null;p.lastTime=t;p.clips=[];
    attach(p.recording,{progressive:p,natural:()=>p.natural,time:()=>p.target,autoplay:()=>p.want})
      .catch(e=>{if(ticket===sequence){noteNarration('error',{name:e?.name||'Error',during:'handover'});stop('error');status('Narration unavailable: '+e.message);}})
      .finally(()=>{if(old)URL.revokeObjectURL(old);});
  }
  p.groupReady=(i,clip)=>{
    if(!live())return;
    p.hz=clip.hz;p.clips[i]=clip.pcm;p.samples[i]=Math.round(clip.pcm.size/2);
    p.layout=N.layout(p.samples,pauses,p.hz,total);
    if(!p.started){
      // A voice preview keeps the existing path: the chapter waits for Play after the preview.
      if(previewWorker||previewAudio)return;
      const at=savedSeconds(chapter.id),d=decision(at);
      noteNarration('decision',{group:i,play:d.play,reason:d.reason,buffered:Math.round(d.state.bufferedSeconds*10)/10,
        msPerChar:Math.round(d.state.msPerChar),measured:d.state.measuredThisRun,slow:d.slow});
      if(d.play){p.started=true;p.want=true;playingChapter=chapter.id;noteNarration('progressive-start',{at:Math.round(at)});void playFrom(at);}
      // Waiting is the policy, not a failure: say why, so Cancel preparation is not pressed to start.
      else if(generating)$('hint').textContent=d.slow
        ?'This device prepares speech slower than it plays, so listening starts near the end of preparation. It starts automatically.'
        :'Listening starts automatically once enough is prepared to play without pauses.';
      return;
    }
    // Only playback that is still wanted resumes; an explicit pause is never undone here.
    if(p.buffering&&p.want&&!p.failed&&N.locate(p.layout,p.hz,p.pending)>=0&&decision(p.pending).play)void playFrom(p.pending);
  };
  // Returns false if playback never started, so the caller uses the existing full-chapter path unchanged.
  p.finish=recording=>{
    if(!live()||!p.started)return false;
    p.complete=true;p.recording=recording;
    if(p.failed||p.buffering||p.loading||!p.want||audio.paused)handoff(p.time());
    return true;
  };
  p.toggle=()=>{
    if(p.handedOff){
      // The full recording is loading: record the intent; attach() applies it.
      if(!owned())return;
      p.want=!p.want;$('play').textContent=p.want?'Pause':'Resume';
      status(p.want?'Opening the full chapter…':'Paused. Opening the full chapter…');
      announceNarration(p.want?'buffering':'paused',p);return;
    }
    if(!live())return;
    if(p.want){p.want=false;audio.pause();checkpoint();showState();return;}
    p.want=true;
    if(p.buffering){if(!p.failed&&N.locate(p.layout,p.hz,p.pending)>=0)void playFrom(p.pending);else showState();}
    else if(!p.loading)play(p.loadToken);
  };
  p.seek=t=>{
    t=Math.max(0,t);
    if(p.handedOff){if(owned()){p.target=t;p.natural=false;}return;}
    if(!live())return;
    if(p.complete){handoff(t);return;}
    if(p.failed){p.pending=p.lastTime=t;return;}
    void playFrom(t);
  };
  // Pause or play from outside the controller: native controls, media keys, OS interruptions.
  // Pauses caused by the controller's own transitions (loading, buffering, fallback, segment end) are ignored.
  p.externalPause=()=>{
    if(!live()||!p.want||audio.ended||p.loading||p.buffering||p.failed)return;
    p.want=false;checkpoint();showState();
  };
  p.externalPlay=()=>{if(live()&&!p.want)p.want=true;};
  p.dispose=()=>{
    invalidate();p.clips=[];
    if(p.segUrl){URL.revokeObjectURL(p.segUrl);p.segUrl=null;}
  };
  return p;
}
async function read(){
  stopPreview();
  if(!chapter?.text.trim()){status('Paste or write a chapter first.');return;}
  const key=chapter.id+'|'+$('voice').value;
  if(activeProgressive?.started&&generating){activeProgressive.toggle();return;}
  // During preparation this button reads "Cancel preparation": a press cancels on purpose.
  if(generating){noteNarration('cancel',{by:'button',progressive:!!activeProgressive});stop('cancel-button');return;}
  if(url && readyKey===key){
    if(!audio.paused){audio.pause();return;}
    try{await audio.play();}catch{status('Tap Play on the audio controls.');}return;
  }
  ++probe;const ticket=++sequence, groups=spokenGroups(), parts=[];cancelMetadataWait();
  parallelRun?.abort();parallelRun=null;
  if(!groups.length){status('Add a spoken line to this chapter.');return;}
  generating=true;$('play').textContent='Cancel preparation';
  // Attach the full-chapter recording. Used by both paths. For a progressive handover the controller keeps
  // the latest position and pause intent until the recording is ready, then this applies them.
  // Runs once per completed play-through of this generation's recording; advance=false finishes without
  // moving to the next chapter (playback was paused when the chapter ended).
  let ending=false;
  async function chapterEnded(advance=true){
    if(ending||ticket!==sequence||!url||audio.getAttribute('src')!==url)return;
    ending=true;
    try{
      localWrite('time-'+playingChapter,0);playingChapter=null;cover();status('Chapter finished');
      noteNarration('chapter-end',{advance});
      if(!advance){$('play').textContent='Play';return;}
      const next=book.chapters[book.chapters.findIndex(c=>c.id===chapter.id)+1];
      if(!next){noteNarration('next',{result:'last-chapter'});return;}
      // Same text selectChapter shows: writing that is still being saved counts.
      const pending=writes.get(next.id)?.content;
      const text=chapterContent(pending||await result(db.transaction('texts').objectStore('texts').get(next.id))).text;
      if(ticket!==sequence){noteNarration('next',{result:'superseded'});return;}
      if(!text.trim()){noteNarration('next',{result:'empty',pending:!!pending});return;}
      const selected=await selectChapter(next.id);
      noteNarration('next',{result:selected?'selected':'superseded',pending:!!pending});
      if(selected)read();
    }finally{ending=false;}
  }
  async function attach(recording,start){
    if(ticket!==sequence)return;
    const handover=!!start.progressive;
    $('hint').textContent='';
    url=URL.createObjectURL(recording);readyKey=key;audio.src=url;audio.playbackRate=Number($('speed').value);
    if(!handover){status('Ready to play');endPreparation();generating=false;$('play').textContent='Play';}
    const loaded=await waitForMetadata();
    if(loaded==='stale'||ticket!==sequence)return;
    if(loaded==='error')throw Error('Cannot open chapter recording');
    if(handover){endPreparation();generating=false;}
    playingChapter=chapter.id;
    // Only a natural end with no later seek finishes here; any requested position, even past the end,
    // is clamped like the full-chapter path and keeps the latest pause intent.
    const finished=!!start.natural?.();
    audio.currentTime=finished?0:Math.min(start.time(),Math.max(0,audio.duration-.1));
    audio.onended=()=>chapterEnded();
    // From here the recording, not the controller, reports the chapter position.
    if(handover&&activeProgressive===start.progressive)activeProgressive=null;
    noteNarration('attach',{handover,finished,autoplay:!!start.autoplay(),duration:Math.round(audio.duration)});
    if(finished){chapterEnded(start.autoplay());return;}
    if(!start.autoplay()){status('Ready to play');$('play').textContent='Resume';announceNarration('ready',null);return;}
    if(handover)$('play').textContent='Play';
    if(previewWorker||previewAudio){status('Chapter ready. Tap Play after your preview.');return;}
    try{await audio.play();}catch(e){noteNarration('play-rejected',{name:e?.name||'Error',path:'full'});status('Chapter ready. Tap Play.');}
  }
  try{
    const id=chapter.id,hash=await recordingHash(groups);
    const signature=offlineAndroid?(hash||await recordingHash(groups,true)):null;
    // A single replaceable recording bounds persistent audio storage across tabs.
    let recording,alreadyKept=false;
    try{
      if(offlineAndroid&&localRead('keep-'+id,false)){recording=await getDownload(id,signature);alreadyKept=!!recording;}
      if(!recording && hash){
        const recent=await result(db.transaction('recordings').objectStore('recordings').get('recent'));
        if(recent?.hash===hash && usableRecording(recent.audio))recording=recent.audio;
      }
    }catch{}
    if(ticket!==sequence)return;
    noteNarration('read',{groups:groups.length,chars:groups.reduce((n,[line])=>n+line.length,0),cached:!!recording,
      progressive:progressiveEnabled(),deviceVoice:groups.some(g=>g[2].startsWith('android:'))});
    if(!recording){
    backgroundPreparation(true);
    const started=performance.now(),total=groups.reduce((n,[line])=>n+line.length,0);
    // Seed the first estimate from a previous run with the same narrator.
    // Never learn inference speed from a cached clip or a voice preview.
    // Two engines only for bundled voices and chapters with more than one group.
    const parallel=parallelEnabled()&&groups.length>1&&groups.every(g=>!effectiveVoice(g[2]).startsWith(prefix));
    const rateKey='preparation-ms-per-character-'+groups[0][2]+(parallel?'-parallel':'');
    const prior=Number(localRead(rateKey,0));
    let completed=0,estimateAt=prior>0?started+prior*total:0,hz=0;
    let measuredChars=0,measuredMs=0;
    function progress(){
      const seconds=Math.ceil((estimateAt-performance.now())/1000);
      const left=!estimateAt?'Estimating time…':seconds>0?'About '+clock(seconds)+' left':'Updating estimate…';
      $('preparation').hidden=false;
      $('preparation').textContent='Preparing '+chapter.title+' · '+Math.floor(100*completed/total)+'% · '+left;
    }
    status('Preparing '+chapter.title);
    $('hint').textContent=progressiveEnabled()?'Listening starts automatically once enough is prepared to play without pauses.':'Playback starts automatically';
    progress();preparationTimer=setInterval(progress,1000);
    // Device voices keep the full-chapter path in this experimental slice.
    const progressive=progressiveEnabled()&&groups.every(g=>!g[2].startsWith('android:'))?createProgressive({ticket,groups,attach,
      rateInfo:()=>measuredChars>0?{msPerChar:measuredMs/measuredChars,measured:true}:{msPerChar:prior,measured:false}}):null;
    activeProgressive=progressive;
    // Handles each prepared group, in chapter order, for both paths.
    function consume(i,clip,cached,ms){
      const [line,,voice]=groups[i];
      completed+=line.length;
      const now=performance.now();
      if(!cached && voice===groups[0][2] && !previewAudio && !previewWorker){
        // Two engines overlap: their effective rate is elapsed time per character delivered.
        measuredChars+=line.length;measuredMs=parallel?now-started:measuredMs+ms;
      }
      estimateAt=now+(now-started)*(total-completed)/completed;
      progress();
      hz=clip.hz;parts.push(clip.pcm);
      if(i+1<groups.length)parts.push(new Blob([new Int16Array(Math.round(groups[i][1]*hz))]));
      noteNarration('group',{i,ms:Math.round(ms),chars:line.length,cached});
      progressive?.groupReady(i,clip);
    }
    let from=0,fellBack=false,retired=0;
    if(parallel){
      const control=new AbortController();parallelRun=control;
      const voice0=effectiveVoice(groups[0][2]),created=[],engines=[],inflight=new Map(),startedAt=new Map(),retiredEngines=new Set();
      let consumeError=null;
      const notice=text=>{if(generating&&ticket===sequence)$('hint').textContent=text;};
      try{
        // Each engine is registered as soon as it exists, so every exit below closes it.
        for(let k=0;k<2;k++){
          try{created.push(createParallelEngine());}
          catch(error){retired++;noteNarration('engine-retired',{engine:k,group:null,reason:'start',name:error?.name||'Error'});}
        }
        if(!created.length)throw Error('No voice engine could start');
        // The second engine warms only once the first has finished warming (or failed), never after a cancel.
        let previous=Promise.resolve();
        for(const engine of created){
          const ready=previous.then(()=>{if(control.signal.aborted)throw Error('Cancelled');return engine.call({voice:voice0,warm:true});});
          ready.catch(()=>{});previous=ready.catch(()=>{});
          engines.push({engine,ready});
        }
        if(created.length<2)notice('Continuing with one voice engine.');
        noteNarration('parallel',{engines:engines.length});
        const run=await StoryNarrationPool.runOrdered({count:groups.length,engines,signal:control.signal,timeoutMs:parallelGroupTimeoutMs,
          render:(e,i,signal)=>{
            startedAt.set(i,performance.now());
            // A failed or timed-out engine is retired and closed now, not at the end of the chapter. The scheduler's
            // own time-out drives this, even when the render waits on a clip shared with the other engine.
            const retire=(reason,name)=>{
              if(retiredEngines.has(e)||control.signal.aborted||ticket!==sequence)return;
              retiredEngines.add(e);e.engine.close();retired++;
              noteNarration('engine-retired',{engine:engines.indexOf(e),group:i,reason,name});
              notice('Continuing with one voice engine.');
            };
            const onAbort=()=>{if(signal.reason==='timeout')retire('timeout','TimeoutError');};
            signal.addEventListener('abort',onAbort,{once:true});
            return renderOnEngine(e,groups[i][0],groups[i][2],signal,inflight).catch(error=>{
              if(!signal.aborted)retire('error',error?.name||'Error');
              throw error;
            }).finally(()=>signal.removeEventListener('abort',onAbort));
          },
          onResult:(i,r)=>{
            if(ticket!==sequence){control.abort();return;}
            try{consume(i,r.clip,r.cached,performance.now()-startedAt.get(i));}catch(error){consumeError=error;throw error;}
            from=i+1;
          }});
        retired=Math.max(retired,run.stats.retired);
        noteNarration('parallel-done',{cancelled:run.cancelled,retired,outOfOrder:run.stats.outOfOrder,maxBuffered:run.stats.maxBuffered});
      }catch(error){
        // An error while handling a prepared group is not an engine failure: report it as before.
        if(consumeError)throw consumeError;
        // No engine left: the remaining groups use the standard single-engine path below.
        if(ticket===sequence){fellBack=true;noteNarration('parallel-fallback',{from,name:error?.name||'Error'});notice('Continuing with the standard voice engine.');}
      }finally{
        for(const engine of created)engine.close();
        if(parallelRun===control)parallelRun=null;
      }
      if(ticket!==sequence)return;
    }
    for(let i=from;i<groups.length;i++){
      const [line,,voice]=groups[i],cached=recentSpeech.has(JSON.stringify([voice,line]));
      const before=performance.now();
      const clip=await renderSpeech(line,voice,ticket);
      if(ticket!==sequence)return;
      consume(i,clip,cached,performance.now()-before);
    }
    // A run that lost an engine or fell back does not represent the two-engine rate.
    if(measuredChars>0&&!fellBack&&!retired)localWrite(rateKey,measuredMs/measuredChars);
    recording=wave(parts,hz);
    worker?.terminate();worker=null;
    parts.length=0;
    if(hash && !(offlineAndroid && localRead('keep-'+id,false)) && recording.size<=16*1024*1024){
      // The optional cache must never prevent playback if storage is full.
      try{
        const store=db.transaction('recordings','readwrite').objectStore('recordings');
        store.put({hash,audio:recording},'recent');
        store.delete('hash');
      }catch{/* The generated recording remains available for playback. */}
    }
    }
    if(offlineAndroid){
      activeRecording=recording;activeSignature=signature;
      if(!alreadyKept && localRead('keep-'+id,false))void keepRecording(id,recording,signature);
    }
    // Progressive playback already started: hand over to the full recording at the same position.
    if(activeProgressive?.finish(recording))return;
    activeProgressive?.dispose();activeProgressive=null;
    const resumeTime=savedSeconds(chapter.id);
    await attach(recording,{time:()=>resumeTime,autoplay:()=>true});
  }catch(e){if(ticket===sequence){noteNarration('error',{name:e?.name||'Error'});stop('error');status('Narration unavailable: '+e.message);}}
}
audio.onplay=()=>{if(playingChapter)rememberPlaying();$('play').textContent='Pause';
  if(activeProgressive?.started){activeProgressive.externalPlay();status('Reading while the rest of the chapter prepares. Playback may pause to buffer.');announceNarration('playing');}else status('Reading chapter');};
audio.onpause=()=>{if(activeProgressive?.started){activeProgressive.externalPause();return;}if(url && audio.paused && !audio.ended){status('Ready to play');checkpoint();$('play').textContent='Resume';}};
$('play').onclick=read;$('voice').onchange=()=>{if(!allowDeviceVoice($('voice').value)){$('voice').value=book.narrator||'af_heart';return;}stop('voice-change');book.narrator=$('voice').value;save();showResume();};$('random').onclick=()=>{stop();const others=Object.keys(names).filter(id=>id!==$('voice').value);$('voice').value=others[Math.floor(Math.random()*others.length)];$('voice').onchange();};
$('speed').onchange=()=>{audio.playbackRate=Number($('speed').value);book.speed=$('speed').value;save();};
$('back').onclick=()=>{const t=narrationTime();if(t!==null){narrationSeek(t-15);return;}if(url)audio.currentTime=Math.max(0,audio.currentTime-15);};$('next').onclick=()=>{const t=narrationTime();if(t!==null){narrationSeek(t+15);return;}if(url&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,audio.currentTime+15);};
let playingChapter=null, lastCheckpoint=0;
function localRead(key, fallback){
  try{return JSON.parse(localStorage.getItem('radio:'+key))??fallback;}catch{return fallback;}
}
function localWrite(key,value){
  try{localStorage.setItem('radio:'+key,JSON.stringify(value));return true;}
  catch{status('Your browser could not save your listening position.');return false;}
}
function savedSeconds(id){return Math.max(0,Number(localRead('time-'+id,0))||0);}
function clock(seconds){return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');}
function showResume(){
  const time=savedSeconds(chapter.id);
  $('play').textContent=time>0?'Resume from '+clock(time):'Play';
  $('place').textContent=time>0?'Saved position · '+clock(time):'Beginning of chapter';
}
function checkpoint(){
  const progressive=narrationTime();
  if(!playingChapter||(progressive===null&&(!url||audio.ended||audio.readyState<1)))return false;
  const time=progressive??audio.currentTime;
  if(!localWrite('time-'+playingChapter,time))return false;
  $('place').textContent='Saved position · '+clock(time);
  cover();lastCheckpoint=Date.now();return true;
}
audio.addEventListener('timeupdate',()=>{if(Date.now()-lastCheckpoint>=1000)checkpoint();});
audio.addEventListener('seeked',checkpoint);
window.addEventListener('pagehide',checkpoint);
window.addEventListener('beforeunload',event=>{if(libraryBusy()||pendingLibrarySaves()){event.preventDefault();event.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();});
$('bookmark').onclick=()=>{if(playingChapter){checkpoint();if(activeProgressive?.started){if(activeProgressive.want)activeProgressive.toggle();}else audio.pause();}else showResume();};
$('sr-progressive').checked=progressiveEnabled();
$('sr-progressive').onchange=()=>{localWrite('progressive-narration',$('sr-progressive').checked);noteNarration('setting',{progressive:$('sr-progressive').checked});};
$('sr-parallel-row').hidden=!parallelOffered();
$('sr-parallel').checked=parallelEnabled();
$('sr-parallel').onchange=()=>{localWrite('parallel-narration',$('sr-parallel').checked);noteNarration('setting',{parallel:$('sr-parallel').checked});};
$('sr-narration-diagnostics').onclick=async()=>{
  const text=narrationDiagnostics(),box=$('sr-narration-diagnostics-text');
  box.value=text;box.hidden=false;box.select();
  try{await navigator.clipboard.writeText(text);$('sr-narration-diagnostics-status').textContent='Copied. Paste it into your test report.';}
  catch{$('sr-narration-diagnostics-status').textContent='Select the text below and copy it into your test report.';}
};
function assignVoice(start,end,name){
  stop();
  const ranges=(chapter.ranges||[]).flatMap(r=>{
    if(r.end<=start||r.start>=end)return [r];
    return [r.start<start?{...r,end:start}:null,r.end>end?{...r,start:end}:null].filter(Boolean);
  });
  ranges.push({start,end,name});chapter.ranges=ranges.sort((a,b)=>a.start-b.start);
  saveText();showResume();cover();
  clearUndo();
}
function drawCast(){
  $('sentencePanel').hidden=!prefs.sentences || !book.cast?.length;refreshSentences();
  const assign=$('assignments');assign.replaceChildren();
  if(book.cast?.length){
    const label=document.createElement('p');label.textContent='Highlight dialogue, then choose its speaker.';assign.append(label);
    for(const person of book.cast){
      const button=document.createElement('button');button.textContent=person.name;
      button.onclick=()=>{
        const {selectionStart:start,selectionEnd:end}=$('text');
        if(start===end){label.textContent='Select some chapter text first.';return;}
        assignVoice(start,end,person.name);label.textContent='Assigned to '+person.name+'.';
      };
      assign.append(button);
    }
  }
  const list=$('cast');list.replaceChildren();
  for(const person of book.cast||[]){
    const row=document.createElement('div'), name=document.createElement('strong'), select=document.createElement('select'), remove=document.createElement('button');
    name.textContent=person.name;select.setAttribute('aria-label','Voice for '+person.name);
    for(const [id,label] of Object.entries(names))select.add(new Option(label,id));
    ensureDeviceOption(select,person.voice);select.dataset.voice=person.voice;
    select.value=person.voice;select.onchange=()=>{if(!allowDeviceVoice(select.value)){select.value=person.voice;return;}stop();person.voice=select.value;select.dataset.voice=person.voice;save();showResume();};
    remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+person.name);
    remove.onclick=()=>{stop();book.cast=book.cast.filter(p=>p!==person);save();drawCast();showResume();};
    row.className='cast-row';row.append(name,select,remove);list.append(row);
  }
}
$('add-character').onclick=()=>{
  const input=$('character'),name=input.value.trim();input.setCustomValidity('');
  if(!name || name.includes(':') || (book.cast||[]).some(p=>p.name.toLowerCase()===name.toLowerCase())){
    input.setCustomValidity('Use a unique character name without a colon.');input.reportValidity();return;
  }
  stop();book.cast||=[];book.cast.push({name,voice:Object.keys(names).find(v=>v!==$('voice').value)});
  input.value='';save();drawCast();showResume();
};
$('character').oninput=e=>e.target.setCustomValidity('');
function castUnits(text,narrator,cast,ranges=[]){
  if(ranges.length){
    const groups=[];let offset=0;
    for(const r of ranges){
      const speaker=cast.find(p=>p.name===r.name);
      if(!speaker)continue;
      groups.push(...castUnits(text.slice(offset,r.start),narrator,cast));
      for(const [line,pause] of units(text.slice(r.start,r.end)))groups.push([line,pause,speaker.voice]);
      offset=r.end;
    }
    return groups.concat(castUnits(text.slice(offset),narrator,cast));
  }
  const voices=new Map(cast.map(p=>[p.name.toLowerCase(),p.voice]));
  const output=[];let paragraph=[], current=narrator;
  function flush(){for(const [line,pause] of units(paragraph.join('\n')))output.push([line,pause,current]);paragraph=[];}
  for(const line of text.split(/\r?\n/u)){
    const label=line.match(/^\s*([^:\n]{1,80}):\s*(.*)$/u);
    const named=label && voices.get(label[1].trim().toLowerCase());
    if(named){flush();current=named;paragraph.push(label[2]);flush();current=narrator;}
    else paragraph.push(line);
  }
  flush();return output;
}
document.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=true);
function initVolume(){
  const slider=$('volume');
  const stored=localRead('volume',100);
  const initial=Number.isInteger(stored)&&stored>=0&&stored<=100?stored:100;
  function reflect(){
    const level=audio.muted?0:Math.round(audio.volume*100);
    slider.value=String(level);
    slider.setAttribute('aria-valuetext',level+'%');
    $('volumePercent').textContent=level+'%';
    if(previewAudio)previewAudio.volume=level/100;
    if(testClip)testClip.volume=level/100;
    localWrite('volume',level);
  }
  audio.volume=initial/100;
  audio.addEventListener('volumechange',reflect);
  slider.oninput=()=>{audio.volume=Number(slider.value)/100;audio.muted=false;reflect();};
  reflect();
}
let testClip=null;
$('testSound').onclick=async()=>{
  if(audio.muted||audio.volume===0){$('soundStatus').textContent='Volume is zero. Raise Volume to test sound.';return;}
  if(testClip){testClip.pause();testClip.onended();return;}
  stopPreview();audio.pause();
  const hz=24000,pcm=new Int16Array(hz*0.6);
  for(let i=0;i<pcm.length;i++)pcm[i]=Math.round(5400*Math.sin(i*2*Math.PI*440/hz)*Math.min(1,i/240,(pcm.length-i)/480));
  const src=URL.createObjectURL(wave([new Blob([pcm])],hz)),clip=new Audio(src);testClip=clip;clip.volume=audio.volume;
  clip.onended=()=>{URL.revokeObjectURL(src);testClip=null;$('soundStatus').textContent='Sound test finished.';};
  try{await clip.play();}catch{clip.onended();$('soundStatus').textContent='Could not play the sound. Check the device audio output.';}
};
setUpDownloads();
initVolume();
initAccessibility();
initDeviceSpeech();
init().then(()=>{document.querySelectorAll('button,input,select,textarea').forEach(el=>{if(!el.closest('[data-sr-screen="account"]'))el.disabled=false;});refreshChapterOrderControls();refreshHistory();showJournalRecovery();$('save').textContent=savedMessage();window.srLibraryReady=true;document.dispatchEvent(new Event('sr-library-ready'));})
.catch(()=>status('The local bookshelf could not open. Keep existing browser storage and try reopening the reader.'));
