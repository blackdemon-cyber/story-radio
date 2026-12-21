/* Optional local walkthrough. Practice controls never write to the live bookshelf. */
(function(){
  const get=id=>document.getElementById(id), dialog=get('sr-writing-tutorial');
  if(!dialog)return;
  const key='radio:writing-tutorial-v1';
  let dismissed=false,step=0,returnFocus=null;
  try{dismissed=localStorage.getItem(key)==='seen';}catch{}
  function remember(){dismissed=true;try{localStorage.setItem(key,'seen');}catch{}get('sr-tutorial-welcome').hidden=true;}
  function showPrompt(route){get('sr-tutorial-welcome').hidden=route!=='write'||dismissed;}
  document.addEventListener('sr-route-rendered',e=>showPrompt(e.detail));
  document.addEventListener('sr-library-ready',()=>showPrompt(get('sr-main').dataset.srCurrent));
  const sample='The young knight entered the castle.';
  const steps=[
    ['Create a book and chapters','Choose New book in Writing Studio. Enter a book title, then Add chapter to create more chapters. Select a chapter from the Edit chapter menu; Move earlier and Move later reorder it. Your existing books remain in the Library.'],
    ['Write and autosave','Type in Chapter text. Story Radio saves automatically on this device. Wait for Saved on this device before closing. If saving fails, follow the unsaved writing warning; interrupted drafts can be recovered as separate books.'],
    ['Set a writing goal','Open Find, replace and writing goal. Enter a whole number, choose Set goal, then write in the chapter. The live count uses actual words, not spaces. Try the sample below.',goalPractice],
    ['Save and restore a version','Open Version history beside the editor. When autosave is ready, choose Save current version, change your chapter, then select the earlier version, review the preview and confirm restoration. Try all three steps with sample text.',versionPractice],
    ['Find and replace','Open Find, replace and writing goal. Enter exact text, choose Find next, then Replace selected or Replace all. Matching is case-sensitive. Practice on the sample below.',findPractice],
    ['Focus on writing','Choose Focus mode beside the word count to hide distractions. Choose Exit focus mode or press Escape to return to all writing controls.'],
    ['Characters, voices and narration','Open Narrator and character voices. Pick a narrator, add character names and voices, then highlight dialogue and assign its speaker. You can also label lines with a character name and a colon. Open Listen and press Play to prepare narration.'],
    ['Export and keep your work safe','Open Export this story to prepare a text, PDF, EPUB or Word document. For a fuller bookshelf backup use the backup option when available. Version history is local and bounded; keep separate copies of important work.']
  ];
  function node(tag,text,attrs={}){
    const el=document.createElement(tag);if(text!==null)el.textContent=text;
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;
  }
  function button(parent,label,id,action){const b=node('button',label,{type:'button',id});b.onclick=action;parent.append(b);return b;}
  function field(parent,label,id,tag,value,attrs={}){
    parent.append(node('label',label,{for:id}));const el=node(tag,null,{id,...attrs});el.value=value;parent.append(el);return el;
  }
  function feedback(text){get('sr-tutorial-feedback').textContent=text;}
  function goalPractice(parent){
    let goal=0;
    const target=field(parent,'Practice word goal','sr-practice-target','input','10',{inputmode:'numeric',maxlength:'7'});
    const count=node('p','',{id:'sr-practice-count'}),bar=node('progress',null,{max:'1',value:'0','aria-label':'Practice word goal'});
    const set=button(parent,'Set practice goal','sr-practice-set',()=>{
      const n=Number(target.value);
      if(!/^\d+$/.test(target.value)||!Number.isInteger(n)||n<1||n>1000000){feedback('Enter a whole number from 1 to 1,000,000.');return;}
      goal=n;update();feedback('Goal set. Add words to the sample text.');
    });
    const text=field(parent,'Practice chapter text','sr-practice-text','textarea',sample);
    parent.append(count,bar);
    function update(){const words=countStoryWords(text.value);count.textContent=goal?words+' / '+goal+' words':words+' words — no practice goal set';bar.max=goal||1;bar.value=goal?Math.min(words,goal):0;}
    text.oninput=update;update();
  }
  function versionPractice(parent){
    const text=field(parent,'Practice chapter text','sr-practice-version-text','textarea',sample);
    let saved=null;
    const status=node('p','No practice version saved.',{id:'sr-practice-version-status'});
    const preview=field(parent,'Saved version preview','sr-practice-version-preview','textarea','',{readonly:''});
    const save=button(parent,'1. Save practice version','sr-practice-save',()=>{
      saved=text.value;preview.value=saved;status.textContent='Practice version saved.';edit.disabled=false;restore.disabled=false;feedback('Now change the practice chapter or use the example edit.');
    });
    const edit=button(parent,'2. Change sample text','sr-practice-edit',()=>{text.value='The young wizard entered the forest.';feedback('The sample changed. Restore the saved version next.');});
    const restore=button(parent,'3. Restore practice version','sr-practice-restore',()=>{
      if(saved===null)return;
      const replaced=text.value;text.value=saved;status.textContent='Practice version restored.';feedback('Restored! The replaced practice draft was: '+replaced+'. Your real chapter was not changed.');
    });
    edit.disabled=restore.disabled=true;parent.append(status);
  }
  function findPractice(parent){
    const text=field(parent,'Practice chapter text','sr-practice-find-text','textarea','The knight saw another knight.');
    const query=field(parent,'Find','sr-practice-find','input','knight');
    const replacement=field(parent,'Replace with','sr-practice-replacement','input','wizard');
    button(parent,'Replace all in sample','sr-practice-replace',()=>{
      if(!query.value){feedback('Enter text to find.');return;}
      const parts=text.value.split(query.value);if(parts.length===1){feedback('No matching text.');return;}
      text.value=parts.join(replacement.value);feedback('Replaced '+(parts.length-1)+' occurrence(s) in the practice text.');
    });
  }
  function render(){
    const [title,instructions,practice]=steps[step];
    get('sr-tutorial-step').textContent='Step '+(step+1)+' of '+steps.length;
    get('sr-tutorial-title').textContent=title;get('sr-tutorial-instructions').textContent=instructions;
    get('sr-tutorial-practice').replaceChildren();feedback('');
    get('sr-tutorial-back').disabled=step===0;
    get('sr-tutorial-next').textContent=step===steps.length-1?'Finish tutorial':'Next';
    if(practice)practice(get('sr-tutorial-practice'));
    get('sr-tutorial-title').focus();
  }
  function open(){
    returnFocus=document.activeElement;step=0;remember();
    if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
    render();
  }
  function finish(){
    remember();if(typeof dialog.close==='function'&&dialog.open)dialog.close();else dialog.removeAttribute('open');
    const focus=returnFocus&&!returnFocus.closest('[hidden]')?returnFocus:get('sr-tutorial-reopen');focus?.focus();
  }
  get('sr-tutorial-start').onclick=open;get('sr-tutorial-reopen').onclick=open;
  get('sr-tutorial-skip').onclick=()=>{remember();get('sr-tutorial-reopen').focus();};
  get('sr-tutorial-back').onclick=()=>{if(step>0){step--;render();}};
  get('sr-tutorial-next').onclick=()=>{if(step===steps.length-1)finish();else{step++;render();}};
  get('sr-tutorial-close').onclick=finish;get('sr-tutorial-exit').onclick=finish;
  dialog.addEventListener('cancel',event=>{event.preventDefault();finish();});
})();
