(() => {
  const shelf = byId('books'), list = byId('chapters'), saved = byId('saved');
  const title = byId('book-title'), heading = byId('chapter-title');
  const books = new Map(), chapters = new Map();
  const palettes = ['#bdde87','#f8a16e','#97bfff','#eaa9d4','#ddca72'];
  const uid = () => crypto.randomUUID();
  let book, chapter, db, revision = 0, order = 0;
  const editable = ['books','chapters','book-title','chapter-title','new-book','add-chapter','design','cover-file','story','sample'];
  function enable(value) { editable.forEach(id => byId(id).disabled = !value); }
  enable(false);
  function persist(records = []) {
    if (!db) return;
    const version = ++revision;
    saved.textContent = 'Saving…';
    try {
      const tx = db.transaction('records','readwrite');
      const store = tx.objectStore('records');
      records.forEach(record => store.put(record));
      store.put({id:'selection',bookId:book.id,chapterId:chapter.id});
      tx.oncomplete = () => { if (version === revision) saved.textContent = 'Saved on this device'; };
      tx.onabort = () => { saved.textContent = 'Save failed. Keep this page open and copy your text before leaving.'; };
    } catch { saved.textContent = 'Save unavailable. Keep a copy of your text.'; }
  }
  function parts() { return [...chapters.values()].filter(c => c.bookId === book.id).sort((a,b) => a.order-b.order); }
  function paint() {
    const cover = byId('cover');
    cover.style.setProperty('--ink',palettes[book.theme]);
    cover.style.backgroundImage = book.image ? 'url("' + book.image + '")' : '';
    byId('cover-title').textContent = book.title || 'Untitled book';
    cover.setAttribute('aria-label','Cover of ' + (book.title || 'Untitled book'));
  }
  function show() {
    shelf.replaceChildren(...[...books.values()].map(b => new Option(b.title || 'Untitled book',b.id)));
    list.replaceChildren(...parts().map((c,i) => new Option((i+1) + ' · ' + (c.title || 'Untitled chapter'),c.id)));
    shelf.value = book.id;
    list.value = chapter.id;
    title.value = book.title;
    heading.value = chapter.title;
    story.value = chapter.text;
    paint();
    reset();
  }
  function makeChapter() {
    const c = {id:uid(),type:'chapter',bookId:book.id,order:++order,title:'Chapter ' + (parts().length+1),text:''};
    chapters.set(c.id,c);
    return c;
  }
  function newBook() {
    book = {id:uid(),type:'book',title:'Untitled book',theme:books.size % palettes.length,image:''};
    books.set(book.id,book);
    chapter = makeChapter();
    show(); persist([book,chapter]);
  }
  byId('new-book').onclick = () => { newBook(); title.select(); };
  byId('add-chapter').onclick = () => { chapter=makeChapter(); show(); persist([chapter]); story.focus(); };
  shelf.onchange = () => { book=books.get(shelf.value); chapter=parts()[0]; show(); persist(); };
  list.onchange = () => {
    const resume = state === 'playing';
    chapter=chapters.get(list.value); show(); persist();
    if (resume && chunks.length) speak();
  };
  window.nextStoryChapter = () => {
    const items = parts(), next = items[items.findIndex(c => c.id === chapter.id)+1];
    if (!next || !next.text.trim()) return false;
    chapter = next; show(); persist(); speak(); return true;
  };
  title.oninput = () => {
    book.title = title.value; shelf.selectedOptions[0].text = book.title || 'Untitled book'; paint(); persist([book]);
  };
  heading.oninput = () => {
    chapter.title = heading.value;
    list.selectedOptions[0].text = (list.selectedIndex+1) + ' · ' + (chapter.title || 'Untitled chapter');
    persist([chapter]);
  };
  story.addEventListener('input',() => { chapter.text=story.value; persist([chapter]); });
  byId('design').onclick = () => { book.image=''; book.theme=(book.theme+1)%palettes.length; paint(); persist([book]); };
  byId('cover-file').onchange = async e => {
    const file=e.target.files[0], target=book;
    if (!file) return;
    const url=URL.createObjectURL(file);
    try {
      const img=new Image(); img.src=url; await img.decode();
      const canvas=document.createElement('canvas');
      const factor=Math.min(1,900/Math.max(img.width,img.height));
      canvas.width=Math.max(1,Math.round(img.width*factor)); canvas.height=Math.max(1,Math.round(img.height*factor));
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      target.image=canvas.toDataURL('image/jpeg',.82); paint(); persist([target]);
    } catch { saved.textContent='Couldn’t open that cover. Try a JPEG or PNG.'; }
    finally { URL.revokeObjectURL(url); e.target.value=''; }
  };
  async function open() {
    const request=indexedDB.open('story-radio-books',1);
    request.onupgradeneeded=() => request.result.createObjectStore('records',{keyPath:'id'});
    db=await new Promise((resolve,reject) => {request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    const read=db.transaction('records').objectStore('records').getAll();
    const rows=await new Promise((resolve,reject)=>{read.onsuccess=()=>resolve(read.result);read.onerror=()=>reject(read.error);});
    for (const row of rows) {
      if (row.type==='book') books.set(row.id,row);
      if (row.type==='chapter') { chapters.set(row.id,row); order=Math.max(order,row.order); }
    }
    const last=rows.find(r=>r.id==='selection');
    book=books.get(last?.bookId)||books.values().next().value;
    if (!book) newBook();
    else {
      chapter=parts().find(c=>c.id===last?.chapterId)||parts()[0];
      show(); saved.textContent='Saved on this device';
    }
    enable(true);
  }
  open().catch(()=>{ newBook(); enable(true); saved.textContent='Storage unavailable. Copy your work before closing.'; });
})();
