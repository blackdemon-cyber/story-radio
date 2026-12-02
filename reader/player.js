const $=id=>document.getElementById(id), audio=$('audio');
const names={af_heart:'Heart · American woman',am_michael:'Michael · American man',bf_emma:'Emma · British woman',bm_george:'George · British man',af_bella:'Bella · American woman',am_puck:'Puck · American man'};
for(const [id,label] of Object.entries(names)) $('voice').add(new Option(label,id));
let db,books=[],book,chapter,worker,url,sequence=0,readyKey='',generating=false;
const status=msg=>$('status').textContent=msg;
const chapterEntry=i=>({id:crypto.randomUUID(),title:'Chapter '+i,text:''});
function newBook(){return {id:crypto.randomUUID(),title:'Untitled book',colour:'#315d47',image:'',chapters:[chapterEntry(1)]};}
function save(){
  if(!db){$('save').textContent='Storage unavailable. Keep a copy of your text.';return;}
  const tx=db.transaction('books','readwrite');tx.objectStore('books').put(book);
  $('save').textContent='Saving…';
  tx.oncomplete=()=>$('save').textContent='Saved on this device';
  tx.onabort=()=>$('save').textContent='Save failed. Keep a copy of your text.';
}
function stop(){
  checkpoint();
  playingChapter=null;
  sequence++;generating=false;
  if(worker){worker.terminate();worker=null;}
  audio.onended=null;audio.pause();audio.removeAttribute('src');audio.load();
  if(url) URL.revokeObjectURL(url);url=null;readyKey='';status('Ready to listen');$('play').textContent='Read aloud';
}
function cover(){
  $('cover').textContent=book.title;$('cover').style.backgroundColor=book.colour;
  $('cover').style.backgroundImage=book.image?'url('+book.image+')':'';$('cover').style.backgroundSize='cover';
}
function show(){
  stop();$('books').replaceChildren(...books.map(b=>new Option(b.title||'Untitled book',b.id)));
  $('chapters').replaceChildren(...book.chapters.map((c,i)=>new Option((i+1)+' · '+c.title,c.id)));
  $('books').value=book.id;$('chapters').value=chapter.id;$('title').value=book.title;
  $('heading').value=chapter.title;$('text').value=chapter.text;$('colour').value=book.colour;cover();
  $('voice').value=book.narrator||'af_heart';
  $('speed').value=localRead('speed','1');
  localWrite('selection',{book:book.id,chapter:chapter.id});
  drawCast(); showResume();
}
async function init(){
  try{
    const req=indexedDB.open('story-radio-native',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('books',{keyPath:'id'});
    db=await new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
    const rd=db.transaction('books').objectStore('books').getAll();
    books=await new Promise((ok,no)=>{rd.onsuccess=()=>ok(rd.result);rd.onerror=()=>no(rd.error);});
  }catch{db=null;}
  if(!books.length){book=newBook();books.push(book);save();}else book=books[0];
  const selected=localRead('selection',{});
  book=books.find(b=>b.id===selected.book)||book;
  chapter=book.chapters.find(c=>c.id===selected.chapter)||book.chapters[0];show();
}
$('newBook').onclick=()=>{book=newBook();books.push(book);chapter=book.chapters[0];show();save();};
$('books').onchange=()=>{book=books.find(b=>b.id===$('books').value);chapter=book.chapters[0];show();};
$('chapters').onchange=()=>{chapter=book.chapters.find(c=>c.id===$('chapters').value);show();};
$('add').onclick=()=>{chapter=chapterEntry(book.chapters.length+1);book.chapters.push(chapter);show();save();};
$('title').oninput=()=>{book.title=$('title').value;$('books').selectedOptions[0].text=book.title;cover();save();};
$('heading').oninput=()=>{chapter.title=$('heading').value;$('chapters').selectedOptions[0].text=chapter.title;save();};
$('text').oninput=()=>{stop();chapter.text=$('text').value;localWrite('time-'+chapter.id,0);showResume();save();};
$('colour').oninput=()=>{book.colour=$('colour').value;book.image='';cover();save();};
$('photo').onchange=async e=>{
  const target=book,file=e.target.files[0];if(!file)return;
  const pic=await createImageBitmap(file),c=document.createElement('canvas'),k=Math.min(1,800/Math.max(pic.width,pic.height));
  c.width=Math.max(1,Math.round(pic.width*k));c.height=Math.max(1,Math.round(pic.height*k));c.getContext('2d').drawImage(pic,0,0,c.width,c.height);pic.close();
  target.image=c.toDataURL('image/jpeg',.82);if(target===book){cover();save();}else if(db){db.transaction('books','readwrite').objectStore('books').put(target);}
};
function units(text){
  const result=[];
  for(const p of text.trim().split(/\n\s*\n/u)){
    let group='';
    const sentences=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('en',{granularity:'sentence'}).segment(p),s=>s.segment):[p];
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
async function read(){
  if(!chapter?.text.trim()){status('Paste or write a chapter first.');return;}
  const key=chapter.id+'|'+$('voice').value;
  if(generating){stop();return;}
  if(url && readyKey===key){
    if(!audio.paused){audio.pause();return;}
    try{await audio.play();}catch{status('Tap Play on the audio controls.');}return;
  }
  const ticket=++sequence, groups=castUnits(chapter.text,$('voice').value,book.cast||[]), parts=[];
  if(!groups.length){status('Add a spoken line to this chapter.');return;}
  generating=true;$('play').textContent='Cancel preparation';
  try{
    const signature=JSON.stringify(groups);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature))),b=>b.toString(16).padStart(2,'0')).join('');
    const cacheKey=new URL('chapter-recordings/'+hash,location.href).href;
    let cache, recording;
    try{cache=await caches.open('radio-local-recordings-v1');recording=await (await cache.match(cacheKey))?.blob();}catch{}
    if(ticket!==sequence)return;
    if(!recording){
    worker ||= new Worker('voice-worker.js',{type:'module'});let hz=0;
    for(let i=0;i<groups.length;i++){
      status('Preparing chapter · '+Math.floor(i*100/groups.length)+'%');
      const data=await new Promise((ok,no)=>{
        worker.onmessage=e=>e.data.error?no(Error(e.data.error)):ok(e.data);
        worker.onerror=e=>no(Error(e.message||'Voice engine failed'));
        worker.postMessage({voice:groups[i][2],text:groups[i][0]});
      });
      if(ticket!==sequence)return;
      hz=data.hz;const pcm=Int16Array.from(data.samples,x=>Math.round(32767*Math.max(-1,Math.min(1,x))));
      let first=0,last=pcm.length;while(first<last && Math.abs(pcm[first])<16)first++;while(last>first && Math.abs(pcm[last-1])<16)last--;
      parts.push(new Blob([pcm.subarray(Math.max(0,first-300),Math.min(pcm.length,last+300)),new Int16Array(i+1<groups.length?Math.round(groups[i][1]*hz):0)]));
    }
    recording=wave(parts,hz);
    if(cache) void cache.put(cacheKey,new Response(recording)).then(async()=>{
      const keys=await cache.keys(); await Promise.all(keys.slice(0,Math.max(0,keys.length-4)).map(k=>cache.delete(k)));
    }).catch(()=>{});
    }
    const resumeTime=savedSeconds(chapter.id);
    url=URL.createObjectURL(recording);readyKey=key;audio.src=url;audio.playbackRate=Number($('speed').value);generating=false;$('play').textContent='Play';
    await new Promise((ok,no)=>{audio.onloadedmetadata=ok;audio.onerror=()=>no(Error('Cannot open chapter recording'));if(audio.readyState>=1)ok();});
    if(ticket!==sequence)return;
    audio.currentTime=Math.min(resumeTime,Math.max(0,audio.duration-.1));playingChapter=chapter.id;
    audio.onended=()=>{localWrite('time-'+playingChapter,0);playingChapter=null;const next=book.chapters[book.chapters.indexOf(chapter)+1];if(next?.text.trim()){chapter=next;show();read();}else status('Chapter finished');};
    try{await audio.play();}catch{status('Chapter ready. Tap Play.');}
  }catch(e){if(ticket===sequence){stop();status('Narration unavailable: '+e.message);}}
}
audio.onplay=()=>{$('play').textContent='Pause';status('Reading chapter');};audio.onpause=()=>{if(url){checkpoint();$('play').textContent='Resume';}};
$('play').onclick=read;$('voice').onchange=()=>{stop();book.narrator=$('voice').value;save();showResume();};$('random').onclick=()=>{stop();const others=Object.keys(names).filter(id=>id!==$('voice').value);$('voice').value=others[Math.floor(Math.random()*others.length)];$('voice').onchange();};
$('speed').onchange=()=>{audio.playbackRate=Number($('speed').value);localWrite('speed',$('speed').value);};
$('back').onclick=()=>{if(url)audio.currentTime=Math.max(0,audio.currentTime-15);};$('next').onclick=()=>{if(url&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,audio.currentTime+15);};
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
  $('play').textContent=time>0?'Resume from '+clock(time):'Read aloud';
  $('place').textContent=time>0?'Saved position · '+clock(time):'Beginning of chapter';
}
function checkpoint(){
  if(!playingChapter||!url||audio.ended||audio.readyState<1)return false;
  const time=audio.currentTime;
  if(!localWrite('time-'+playingChapter,time))return false;
  $('place').textContent='Saved position · '+clock(time);
  lastCheckpoint=Date.now();return true;
}
audio.addEventListener('timeupdate',()=>{if(Date.now()-lastCheckpoint>=1000)checkpoint();});
audio.addEventListener('seeked',checkpoint);
window.addEventListener('pagehide',checkpoint);
document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();});
$('bookmark').onclick=()=>{if(playingChapter){checkpoint();audio.pause();}else showResume();};
$('restart').onclick=()=>{if(!chapter)return;if(url)audio.currentTime=0;localWrite('time-'+chapter.id,0);if(!url)showResume();else $('place').textContent='Beginning of chapter';};
function drawCast(){
  const list=$('cast');list.replaceChildren();
  for(const person of book.cast||[]){
    const row=document.createElement('div'), name=document.createElement('strong'), select=document.createElement('select'), remove=document.createElement('button');
    name.textContent=person.name;select.setAttribute('aria-label','Voice for '+person.name);
    for(const [id,label] of Object.entries(names))select.add(new Option(label,id));
    select.value=person.voice;select.onchange=()=>{stop();person.voice=select.value;save();showResume();};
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
function castUnits(text,narrator,cast){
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
init();