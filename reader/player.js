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
  chapter=book.chapters[0];show();
}
$('newBook').onclick=()=>{book=newBook();books.push(book);chapter=book.chapters[0];show();save();};
$('books').onchange=()=>{book=books.find(b=>b.id===$('books').value);chapter=book.chapters[0];show();};
$('chapters').onchange=()=>{chapter=book.chapters.find(c=>c.id===$('chapters').value);show();};
$('add').onclick=()=>{chapter=chapterEntry(book.chapters.length+1);book.chapters.push(chapter);show();save();};
$('title').oninput=()=>{book.title=$('title').value;$('books').selectedOptions[0].text=book.title;cover();save();};
$('heading').oninput=()=>{chapter.title=$('heading').value;$('chapters').selectedOptions[0].text=chapter.title;save();};
$('text').oninput=()=>{stop();chapter.text=$('text').value;save();};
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
  const ticket=++sequence, selected=$('voice').value, groups=units(chapter.text), parts=[];
  generating=true;$('play').textContent='Cancel preparation';
  try{
    worker ||= new Worker('voice-worker.js',{type:'module'});let hz=0;
    for(let i=0;i<groups.length;i++){
      status('Preparing chapter · '+Math.floor(i*100/groups.length)+'%');
      const data=await new Promise((ok,no)=>{
        worker.onmessage=e=>e.data.error?no(Error(e.data.error)):ok(e.data);
        worker.onerror=e=>no(Error(e.message||'Voice engine failed'));
        worker.postMessage({voice:selected,text:groups[i][0]});
      });
      if(ticket!==sequence)return;
      hz=data.hz;const pcm=Int16Array.from(data.samples,x=>Math.round(32767*Math.max(-1,Math.min(1,x))));
      let first=0,last=pcm.length;while(first<last && Math.abs(pcm[first])<16)first++;while(last>first && Math.abs(pcm[last-1])<16)last--;
      parts.push(new Blob([pcm.subarray(Math.max(0,first-300),Math.min(pcm.length,last+300)),new Int16Array(i+1<groups.length?Math.round(groups[i][1]*hz):0)]));
    }
    url=URL.createObjectURL(wave(parts,hz));readyKey=key;audio.src=url;audio.playbackRate=Number($('speed').value);generating=false;$('play').textContent='Play';
    audio.onended=()=>{const next=book.chapters[book.chapters.indexOf(chapter)+1];if(next?.text.trim()){chapter=next;show();read();}else status('Chapter finished');};
    try{await audio.play();}catch{status('Chapter ready. Tap Play.');}
  }catch(e){if(ticket===sequence){stop();status('Narration unavailable: '+e.message);}}
}
audio.onplay=()=>{$('play').textContent='Pause';status('Reading chapter');};audio.onpause=()=>{if(url)$('play').textContent='Resume';};
$('play').onclick=read;$('voice').onchange=stop;$('random').onclick=()=>{stop();const others=Object.keys(names).filter(id=>id!==$('voice').value);$('voice').value=others[Math.floor(Math.random()*others.length)];};
$('speed').onchange=()=>{audio.playbackRate=Number($('speed').value);};
$('back').onclick=()=>{if(url)audio.currentTime=Math.max(0,audio.currentTime-15);};$('next').onclick=()=>{if(url&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,audio.currentTime+15);};
init();