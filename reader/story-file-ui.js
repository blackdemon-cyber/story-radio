/* Review imported text before creating a separate local book; export a saved revision. */
(()=>{
  const get=id=>document.getElementById(id),file=get("sr-import-file"),review=get("sr-import-review"),commit=get("sr-import-confirm"),preview=get("sr-import-preview");
  let pending=null,reading=false,writing=false,ready=false,exportUrl=null,selection=0,exporting=false,exportGeneration=0;
  const msg=s=>{get("sr-import-status").textContent=s;};
  const out=s=>{get("sr-export-status").textContent=s;};
  function update(){commit.disabled=!ready||!pending||reading||writing;file.disabled=!ready||reading||writing;get("sr-import-cancel").disabled=writing;get("sr-export-text").disabled=!ready||exporting;}
  function dismiss(){pending=null;review.hidden=true;preview.value="";get("sr-import-name").value="";get("sr-import-count").textContent="";update();}
  function done(tx){return new Promise((resolve,reject)=>{tx.addEventListener("complete",resolve,{once:true});tx.addEventListener("abort",()=>reject(tx.error||Error("Storage write failed.")),{once:true});});}
  file.addEventListener("change",async()=>{
    const current=++selection;dismiss();msg("");const selected=file.files[0];if(!selected)return;
    reading=true;update();msg("Extracting text on this device…");
    try{
      if(selected.size>SR_IMPORT_MAX_BYTES)throw Error("Choose a file no larger than 16 MiB.");
      const story=await parseStoryFile(selected.name,new Uint8Array(await selected.arrayBuffer()));
      if(current!==selection)return;
      pending=story;get("sr-import-name").value=story.title;get("sr-import-count").textContent=story.chapters.length+" section(s). "+(story.warning||"Review the text before importing.");
      preview.value=story.chapters[0].title+"\n\n"+story.chapters[0].text.slice(0,2000);review.hidden=false;msg("Ready to review. Nothing has been saved yet.");
    }catch(e){if(current===selection)msg("Could not read the file: "+(e?.message||"Try another file."));}
    finally{if(current===selection){reading=false;update();}}
  });
  get("sr-import-cancel").addEventListener("click",()=>{if(writing)return;++selection;reading=false;file.value="";dismiss();msg("Import cancelled. Your library is unchanged.");});
  commit.addEventListener("click",async()=>{
    if(!ready||!pending||writing)return;
    if(pendingLibrarySaves()){msg('Finish saving or recover unsaved edits before importing.');return;}
    const release=beginLibraryOperation('story import');if(!release){msg('Another library operation is in progress. Try again when it finishes.');return;}
    const story=pending,title=get("sr-import-name").value.trim().slice(0,180)||story.title;
    writing=true;update();msg("Saving a new story…");const before=switching;
    let saved=false;
    try{
      const target=newBook();target.title=title;target.chapters=story.chapters.map((c,i)=>({...chapterEntry(i+1),title:c.title.slice(0,180),text:c.text}));
      const tx=db.transaction(["books","shelf","texts"],"readwrite"),finished=done(tx);
      tx.objectStore("books").add(metadata(target));tx.objectStore("shelf").add({id:target.id,title});
      for(const c of target.chapters)tx.objectStore("texts").add({text:c.text,ranges:[],previous:null},c.id);
      await finished;saved=true;
      books.push({id:target.id,title});get("books").add(new Option(title,target.id));
      if(switching===before){await selectBook(target.id,target.chapters[0].id);if(book?.id===target.id)view(true);}
      file.value="";dismiss();msg("Story imported. Your original file and existing books are unchanged.");
    }catch(e){if(saved){file.value="";dismiss();msg("Story saved. Reopen the library to display it.");}else msg("Import not saved. Check available storage and retry. Existing books are unchanged.");}
    finally{release();writing=false;update();}
  });
  function clearExport(){++exportGeneration;if(exportUrl){URL.revokeObjectURL(exportUrl);exportUrl=null;}const link=get("sr-export-download");link.hidden=true;link.removeAttribute("href");get("sr-export-preview").hidden=true;get("sr-export-preview").value="";}
  get("sr-export-text").addEventListener("click",async()=>{
    if(!ready||exporting||!book)return;clearExport();
    if(libraryBusy()||pendingLibrarySaves()){out("Finish library operations and save or recover unsaved edits before exporting.");return;}
    exporting=true;update();out("Preparing saved story…");const target=book.id,version=switching,generation=exportGeneration,format=get("sr-export-format").value;
    try{
      const tx=db.transaction(["books","texts"],"readonly"),saved=await result(tx.objectStore("books").get(target));
      if(!saved)throw Error("Story not saved.");
      const texts=await Promise.all(saved.chapters.map(c=>result(tx.objectStore("texts").get(c.id))));
      if(version!==switching||book.id!==target){out("Story selection changed. Try again.");return;}
      const snapshot={title:saved.title,chapters:saved.chapters.map((c,i)=>({...c,text:chapterContent(texts[i]).text}))};
      const text=storyPlainText(snapshot.title,snapshot.chapters);
      const output=await buildStoryExport(snapshot,format,{id:saved.id});
      if(generation!==exportGeneration||version!==switching||book.id!==target||get("sr-export-format").value!==format){out("Story or format changed. Prepare the export again.");return;}
      const field=get("sr-export-preview");field.value=text;field.hidden=false;
      exportUrl=URL.createObjectURL(new Blob([output.bytes],{type:output.mime}));
      const link=get("sr-export-download");link.href=exportUrl;link.download=output.filename;link.textContent="Download "+format.toUpperCase();link.hidden=false;
      out("Saved "+format.toUpperCase()+" prepared. Download where supported, or copy the plain text preview. Covers and audio are not included.");
    }catch(e){if(generation===exportGeneration)out("Export could not finish: "+(e?.message||"Try again.")+" Your original story is unchanged.");}
    finally{exporting=false;update();}
  });
  const observe=new MutationObserver(()=>{clearExport();out("");});
  observe.observe(get("editChapters"),{childList:true,subtree:true});
  get("text").addEventListener("input",()=>{clearExport();out("");});
  get("title").addEventListener("input",()=>{clearExport();out("");});
  get("heading").addEventListener("input",()=>{clearExport();out("");});
  get("sr-export-format").addEventListener("change",()=>{clearExport();out("");});
  document.addEventListener("sr-library-ready",()=>{ready=true;update();},{once:true});
  if(window.srLibraryReady)ready=true;update();
  const online=()=>{get("sr-network").hidden=navigator.onLine!==false;};window.addEventListener("online",online);window.addEventListener("offline",online);online();
})();
