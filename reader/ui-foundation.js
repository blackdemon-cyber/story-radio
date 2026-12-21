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
  const update=()=>{const total=countStoryWords(text.value);output.textContent=total.toLocaleString()+" "+(total===1?"word":"words");};
  text.addEventListener("input",update);
  text.addEventListener("sr-writing-restored",update);
  const observer=new doc.defaultView.MutationObserver(update);
  const chapters=get("editChapters");if(chapters)observer.observe(chapters,{childList:true,subtree:true});
  const restore=get("restoreDraft");if(restore)restore.addEventListener("click",()=>doc.defaultView.queueMicrotask(update));
  update();
  return {routes,update};
}
if (typeof document !== "undefined") installStoryRadioUI(document);
if (typeof module !== "undefined") module.exports={countStoryWords,installStoryRadioUI};
