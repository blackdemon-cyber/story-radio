/* Story Radio Figma UI foundation: local shortcuts only, no storage or authentication changes. */
function countStoryWords(text) {
  const value=String(text??"");
  if(typeof Intl.Segmenter==="function"){
    let count=0;for(const part of new Intl.Segmenter(undefined,{granularity:"word"}).segment(value))if(part.isWordLike)count++;return count;
  }
  return (value.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)||[]).length;
}
function installStoryRadioUI(doc) {
  const get=id=>doc.getElementById(id);
  const focus=id=>{const n=get(id);if(!n||n.hidden)return false;n.focus({preventScroll:true});n.scrollIntoView({block:"nearest",behavior:"auto"});return true;};
  const open=id=>{const n=get(id);if(!n||n.hidden)return false;n.open=true;const s=n.querySelector("summary");if(s){s.focus({preventScroll:true});s.scrollIntoView({block:"nearest",behavior:"auto"});}return true;};
  const switchTo=(tab,target)=>{const t=get(tab);if(!t||t.disabled)return false;t.click();return focus(target);};
  const routes={home:()=>focus("continue-title"),library:()=>focus("books"),write:()=>switchTo("editTab","text"),listen:()=>switchTo("listenTab","play"),settings:()=>open("prefs"),help:()=>open("guide")};
  const nav=get("sr-nav"),text=get("text"),output=get("sr-word-count");if(!nav||!text||!output)return null;
  // Navigation is handled by navigation.js in the integrated reader.
  if(!doc.getElementById("sr-main"))for(const button of nav.querySelectorAll("[data-sr-route]")){
    const action=routes[button.dataset.srRoute];if(action)button.addEventListener("click",action);
  }
  const goal=get("sr-studio-goal"),progress=get("sr-studio-progress"),goalLabel=get("sr-studio-goal-label");
  const studio=get("edit"),focusButton=get("sr-studio-focus"),font=get("sr-studio-font"),size=get("sr-studio-size"),spell=get("sr-studio-spellcheck");
  function readPreference(key,fallback){try{return doc.defaultView.localStorage.getItem(key)??fallback;}catch{return fallback;}}
  function writePreference(key,value){try{doc.defaultView.localStorage.setItem(key,String(value));}catch{}}
  const target=()=>{const n=Number(goal?.value);return Number.isInteger(n)&&n>=1&&n<=1000000?n:2000;};
  const update=()=>{const total=countStoryWords(text.value);output.textContent=total.toLocaleString()+" "+(total===1?"word":"words");if(progress&&goalLabel){const limit=target();progress.max=limit;progress.value=Math.min(total,limit);goalLabel.textContent=total.toLocaleString()+" / "+limit.toLocaleString()+" words";}};
  if(goal){goal.value=readPreference("sr-studio-chapter-goal","2000");goal.value=String(target());goal.addEventListener("input",update);goal.addEventListener("change",()=>{goal.value=String(target());writePreference("sr-studio-chapter-goal",goal.value);update();});}
  function applyEditorPrefs(){if(font)text.dataset.editorFont=font.value;if(size)text.dataset.editorSize=size.value;if(spell)text.spellcheck=spell.checked;}
  for(const [control,key,allowed,fallback] of [[font,"sr-studio-font",["sans","serif","mono"],"sans"],[size,"sr-studio-size",["normal","large","extra"],"normal"]]){
    if(!control)continue;const saved=readPreference(key,fallback);control.value=allowed.includes(saved)?saved:fallback;control.addEventListener("change",()=>{writePreference(key,control.value);applyEditorPrefs();});
  }
  if(spell){spell.checked=readPreference("sr-studio-spellcheck","false")==="true";spell.addEventListener("change",()=>{writePreference("sr-studio-spellcheck",spell.checked);applyEditorPrefs();});}
  applyEditorPrefs();
  function setFocus(on){if(!studio||!focusButton)return;studio.classList.toggle("sr-studio-focused",on);focusButton.setAttribute("aria-pressed",String(on));focusButton.textContent=on?"Exit focus mode":"Focus mode";}
  focusButton?.addEventListener("click",()=>setFocus(focusButton.getAttribute("aria-pressed")!=="true"));
  doc.addEventListener("keydown",e=>{if(e.key==="Escape"&&studio?.classList.contains("sr-studio-focused")&&!studio.hidden){setFocus(false);focusButton.focus();}});
  doc.addEventListener("sr-reader-view",e=>{if(e.detail!=="write")setFocus(false);});
  const chapterList=get("sr-studio-chapters"),chapterSelect=get("editChapters"),historyNote=get("sr-studio-history-note");
  function refreshHistory(){
    const restore=get("restoreDraft"),card=get("sr-history-card"),excerpt=get("sr-history-excerpt");
    if(!restore||!card||!excerpt)return;
    const previous=typeof chapter!=="undefined"?chapter?.previous:null;
    const available=!restore.hidden;
    card.hidden=!available;if(historyNote)historyNote.hidden=available;
    const value=typeof previous?.text==="string"?previous.text.trim():"";
    excerpt.textContent=value.length>180?value.slice(0,180)+"…":value||"Earlier chapter draft";
  }
  function refreshStudio(){
    update();refreshHistory();
    if(!chapterList||!chapterSelect)return;
    const options=Array.from(chapterSelect.options);
    const signature=JSON.stringify(options.map(o=>[o.value,o.text]));
    if(chapterList.dataset.signature!==signature){
      chapterList.dataset.signature=signature;chapterList.replaceChildren();
      for(const opt of options){const button=doc.createElement("button");button.type="button";button.textContent=opt.text;button.dataset.chapterId=opt.value;button.addEventListener("click",()=>{if(chapterSelect.value!==opt.value){chapterSelect.value=opt.value;chapterSelect.dispatchEvent(new doc.defaultView.Event("change",{bubbles:true}));}});chapterList.append(button);}
    }
    for(const button of chapterList.querySelectorAll("button")){if(button.dataset.chapterId===chapterSelect.value)button.setAttribute("aria-current","true");else button.removeAttribute("aria-current");}
  }
  doc.addEventListener("sr-library-selection",refreshStudio);
  if(chapterSelect)new doc.defaultView.MutationObserver(refreshStudio).observe(chapterSelect,{childList:true,subtree:true,characterData:true});
  if(get("restoreDraft"))new doc.defaultView.MutationObserver(refreshStudio).observe(get("restoreDraft"),{attributes:true,attributeFilter:["hidden"]});
  refreshStudio();
  const layout=studio?.querySelector(".sr-studio-layout"),left=layout?.querySelector(".sr-studio-left"),editor=layout?.querySelector(".sr-studio-editor");
  if(layout&&left&&editor){
    const compact=doc.defaultView.matchMedia("(max-width:55.99rem)");
    const arrange=()=>{const first=compact.matches?editor:left;if(layout.firstElementChild===first)return;const active=doc.activeElement;layout.prepend(first);if(active&&layout.contains(active)&&doc.activeElement!==active)active.focus({preventScroll:true});};
    arrange();compact.addEventListener?.("change",arrange);
  }
  const readAlong=get("readAlong");if(readAlong){const reflect=()=>readAlong.setAttribute("aria-expanded",readAlong.getAttribute("aria-pressed")==="true"?"true":"false");new doc.defaultView.MutationObserver(reflect).observe(readAlong,{attributes:true,attributeFilter:["aria-pressed"]});reflect();}
  text.addEventListener("input",()=>{update();refreshHistory();});
  const play=get("play");if(play){const reflect=()=>{const label=play.textContent.trim();play.dataset.srPlayState=label==="Pause"?"pause":label==="Cancel preparation"?"cancel":"play";};new doc.defaultView.MutationObserver(reflect).observe(play,{childList:true,subtree:true,characterData:true});reflect();}
  const observer=new doc.defaultView.MutationObserver(update);
  const chapters=get("editChapters");if(chapters)observer.observe(chapters,{childList:true,subtree:true});
  const restore=get("restoreDraft");if(restore)restore.addEventListener("click",()=>doc.defaultView.queueMicrotask(refreshStudio));
  update();
  return {routes,update};
}
if (typeof document !== "undefined") installStoryRadioUI(document);
if (typeof module !== "undefined") module.exports={countStoryWords,installStoryRadioUI};
