/* Routes reuse the existing local reader and IndexedDB library. */
const SR_ROUTES=Object.freeze({home:"Home",library:"Library",discover:"Discover",write:"Writing Studio",listen:"Listen",voices:"Voice Library",settings:"Settings",account:"Account",help:"Help"});
function srRouteVisible(screen,route){return String(screen||"").split(/\s+/).includes(route);}
function srSearchBooks(rows,query){
  const normal=s=>String(s||"").normalize("NFKD").replace(/\p{M}/gu,"").toLocaleLowerCase();
  const terms=normal(query).trim().split(/\s+/).filter(Boolean);
  return rows.filter(row=>terms.every(term=>normal(row.title||"Untitled book").includes(term)));
}
function createStoryNavigation(initial="home"){
  let current=Object.hasOwn(SR_ROUTES,initial)?initial:"home",history=[];
  return {current:()=>current,canBack:()=>history.length>0,go(route){if(!Object.hasOwn(SR_ROUTES,route))return false;if(route!==current){history.push(current);if(history.length>30)history.shift();current=route;}return true;},back(){if(history.length)current=history.pop();return current;}};
}
function installStoryNavigation(doc){
  const get=id=>doc.getElementById(id),main=get("sr-main");if(!main)return null;
  const state=createStoryNavigation(),heading=get("sr-page-title"),routeStatus=get("sr-route-status"),back=get("sr-route-back");
  let ready=false,opening=false,applying=false;
  const buttons=()=>Array.from(doc.querySelectorAll("[data-sr-route]"));
  const more=get("sr-more-toggle"),moreRoutes=get("sr-more-routes"),theme=get("sr-theme");
  const media=doc.defaultView.matchMedia("(prefers-color-scheme: dark)");
  function applyTheme(){
    if(!theme)return;
    const value=theme.value;
    doc.body.dataset.srTheme=value==="system"?(media.matches?"dark":"light"):value;
  }
  if(theme){
    try{const saved=doc.defaultView.localStorage.getItem("sr-appearance-theme");if(["system","light","dark"].includes(saved))theme.value=saved;}catch{}
    applyTheme();
    theme.addEventListener("change",()=>{applyTheme();try{doc.defaultView.localStorage.setItem("sr-appearance-theme",theme.value);get("sr-theme-status").textContent="Theme saved on this device.";}catch{get("sr-theme-status").textContent="Theme applied for this session only."; }});
    media.addEventListener?.("change",applyTheme);
  }
  function setMore(open,returnFocus=false){
    if(!more||!moreRoutes)return;
    more.setAttribute("aria-expanded",String(open));
    moreRoutes.toggleAttribute("data-open",open);
    if(returnFocus)more.focus();
  }
  more?.addEventListener("click",()=>setMore(more.getAttribute("aria-expanded")!=="true"));
  doc.addEventListener("keydown",e=>{if(e.key==="Escape"&&more?.getAttribute("aria-expanded")==="true"){e.preventDefault();setMore(false,true);}});
  doc.addEventListener("pointerdown",e=>{if(more?.getAttribute("aria-expanded")==="true"&&!get("sr-nav").contains(e.target))setMore(false);});
  moreRoutes?.addEventListener("focusout",e=>{if(e.relatedTarget&&!get("sr-nav").contains(e.relatedTarget))setMore(false);});

  const announce=s=>{routeStatus.textContent=s;};
  function focus(el){if(el&&!el.hidden){el.focus({preventScroll:true});el.scrollIntoView({block:"nearest",behavior:"auto"});}}
  function refreshVoice(){
    if(!ready||!book)return;
    const voice=book.narrator||"af_heart";
    get("sr-voice-current").textContent="Narrator for "+(book.title||"Untitled book")+": "+(names[voice]||"Installed Android voice");
    for(const button of doc.querySelectorAll("[data-sr-use-voice]")){
      const active=button.dataset.srUseVoice===voice;
      button.setAttribute("aria-pressed",String(active));button.textContent=active?"Current narrator":"Use as narrator";button.disabled=active||opening;
    }
  }
  function renderHomeShelf(){
    if(!ready)return;
    const list=get("sr-home-shelf-list"),count=get("sr-home-shelf-count");
    if(!list||!count)return;
    count.textContent=books.length+" "+(books.length===1?"story":"stories")+" on this device";
    list.replaceChildren();
    const selected=book?.id;
    const rows=[...books].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected)).slice(0,4);
    for(const b of rows){
      const button=doc.createElement("button"),mark=doc.createElement("span"),title=doc.createElement("strong");
      button.type="button";button.className="sr-home-book";button.dataset.srHomeBook=b.id;button.disabled=opening;
      mark.className="sr-home-book-mark";mark.setAttribute("aria-hidden","true");mark.textContent="SR";
      title.textContent=b.title||"Untitled book";
      button.setAttribute("aria-label","Open "+title.textContent+" in Writing Studio");
      button.append(mark,title);button.addEventListener("click",()=>openStory(b.id,"write"));list.append(button);
    }
    if(!rows.length){const p=doc.createElement("p");p.textContent="Start writing or import a story to fill your shelf.";list.append(p);}
  }
  let shelfMode="grid",shelfLimit=24,shelfRevision=0;
  try{if(doc.defaultView.localStorage.getItem("sr-shelf-layout")==="list")shelfMode="list";}catch{}
  function setShelfMode(mode){
    shelfMode=mode;get("sr-shelf-cards").dataset.layout=mode;
    get("sr-shelf-grid").setAttribute("aria-pressed",String(mode==="grid"));
    get("sr-shelf-list").setAttribute("aria-pressed",String(mode==="list"));
    try{doc.defaultView.localStorage.setItem("sr-shelf-layout",mode);}catch{}
  }
  function safeShelfCover(value){
    if(typeof value!=="string"||value.length>12*1024*1024)return false;
    const comma=value.indexOf(",");
    return comma>0&&/^data:image\/(?:png|jpeg|webp);base64$/i.test(value.slice(0,comma))&&value.length-comma>1&&(value.length-comma-1)%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(comma+1));
  }
  let currentArtwork=null;
  function refreshPlayer(){
    if(!ready||!book||!chapter)return;
    const title=book.title||"Untitled book",art=get("sr-player-art"),img=get("sr-player-image");
    get("sr-player-title").textContent=title;get("sr-player-art-title").textContent=title;
    get("sr-player-chapter").textContent="Chapter "+(book.chapters.findIndex(c=>c.id===chapter.id)+1)+" · "+chapter.title;
    const voice=get("voice"),label=voice.selectedOptions[0]?.textContent;
    get("sr-player-narrator").textContent="Narrator · "+(label||"Choose a voice");
    art.style.backgroundColor=/^#[0-9a-f]{6}$/i.test(book.colour||"")?book.colour:"#46315f";
    const source=safeShelfCover(book.image)?book.image:null;
    if(currentArtwork!==source){currentArtwork=source;img.hidden=true;img.removeAttribute("src");if(source)img.src=source;}
  }
  const playerImage=get("sr-player-image");
  playerImage.addEventListener("load",()=>{playerImage.hidden=!currentArtwork||playerImage.getAttribute("src")!==currentArtwork;});
  playerImage.addEventListener("error",()=>{playerImage.hidden=true;});
  for(const id of ["title","heading","colour"])get(id).addEventListener("input",refreshPlayer);
  async function loadShelfArtwork(id,cover,revision){
    try{
      const row=await result(db.transaction("books").objectStore("books").get(id));
      if(revision!==shelfRevision||!cover.isConnected||!row||row.id!==id||!safeShelfCover(row.image))return;
      const img=doc.createElement("img");img.alt="";img.decoding="async";img.loading="lazy";
      img.addEventListener("load",()=>{if(cover.isConnected&&revision===shelfRevision)cover.classList.add("has-artwork");},{once:true});
      img.addEventListener("error",()=>img.remove(),{once:true});img.src=row.image;cover.append(img);
    }catch{/* The title cover remains usable when metadata is unavailable. */}
  }
  function renderShelf(){
    if(!ready||state.current()!=="library")return;
    const revision=++shelfRevision,list=get("sr-shelf-cards"),sort=get("sr-shelf-sort").value;
    const rows=srSearchBooks(books,get("sr-shelf-search").value);
    if(sort==="az"||sort==="za")rows.sort((a,b)=>(sort==="az"?1:-1)*String(a.title||"Untitled book").localeCompare(String(b.title||"Untitled book"),undefined,{sensitivity:"base"}));
    else rows.sort((a,b)=>Number(b.id===book?.id)-Number(a.id===book?.id));
    get("sr-shelf-count").textContent=rows.length+" "+(rows.length===1?"story":"stories")+(rows.length>shelfLimit?" · showing "+shelfLimit:"");
    get("sr-shelf-more").hidden=rows.length<=shelfLimit;
    list.replaceChildren();setShelfMode(shelfMode);
    for(const [i,b] of rows.slice(0,shelfLimit).entries()){
      const card=doc.createElement("article"),cover=doc.createElement("div"),initial=doc.createElement("span"),title=doc.createElement("h3"),actions=doc.createElement("div");
      card.className="sr-shelf-card";card.dataset.bookId=b.id;
      cover.className="sr-shelf-cover";cover.dataset.tone=String(i%4);cover.setAttribute("aria-hidden","true");
      initial.textContent=b.title||"Untitled book";cover.append(initial);
      title.textContent=b.title||"Untitled book";actions.className="sr-shelf-actions";
      for(const [route,label] of [["listen","Listen"],["write","Edit"]]){
        const button=doc.createElement("button");button.type="button";button.textContent=label;button.disabled=opening;
        button.setAttribute("aria-label",label+" "+title.textContent);button.addEventListener("click",()=>openStory(b.id,route));actions.append(button);
      }
      const content=doc.createElement("div");content.className="sr-shelf-card-body";content.append(title,actions);card.append(cover,content);list.append(card);
      void loadShelfArtwork(b.id,cover,revision);
    }
    if(!rows.length){const p=doc.createElement("p");p.textContent="No matching stories. Try another title or start a new book.";list.append(p);}
  }
  for(const id of ["sr-shelf-search","sr-shelf-sort"])get(id).addEventListener(id==="sr-shelf-search"?"input":"change",()=>{shelfLimit=24;renderShelf();});
  get("sr-shelf-grid").addEventListener("click",()=>setShelfMode("grid"));
  get("sr-shelf-list").addEventListener("click",()=>setShelfMode("list"));
  get("sr-shelf-more").addEventListener("click",()=>{shelfLimit+=24;renderShelf();});
  setShelfMode(shelfMode);
  function renderDiscover(){
    if(!ready)return;
    const rows=srSearchBooks(books,get("sr-discover-query").value),list=get("sr-discover-results");
    get("sr-discover-count").textContent=rows.length+" matching "+(rows.length===1?"story":"stories");
    list.replaceChildren();
    for(const b of rows.slice(0,100)){
      const card=doc.createElement("article"),title=doc.createElement("h3"),actions=doc.createElement("div");
      card.className="sr-discover-card";title.textContent=b.title||"Untitled book";actions.className="sr-route-actions";
      for(const [route,label] of [["listen","Listen"],["write","Edit"]]){
        const button=doc.createElement("button");button.type="button";button.textContent=label;button.disabled=opening;
        button.addEventListener("click",()=>openStory(b.id,route));actions.append(button);
      }
      card.append(title,actions);list.append(card);
    }
    if(!rows.length){const p=doc.createElement("p");p.textContent="No matching stories. Try another title or import a document.";list.append(p);}
    if(rows.length>100){const p=doc.createElement("p");p.textContent="Showing the first 100 results. Narrow your search to find more.";list.append(p);}
  }
  function render(focusHeading=true){
    const route=state.current();main.dataset.srCurrent=route;heading.textContent=SR_ROUTES[route];
    for(const section of main.querySelectorAll("[data-sr-screen]"))section.toggleAttribute("data-sr-inactive",!srRouteVisible(section.dataset.srScreen,route));
    for(const button of buttons()){if(button.dataset.srRoute===route)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");}
    back.hidden=!state.canBack();
    more?.classList.toggle("sr-more-active",!!moreRoutes?.querySelector('[aria-current="page"]'));
    setMore(false);
    if(route==="settings")get("prefs").open=true;
    if(route==="help")get("guide").open=true;
    if(route==="voices"){get("voiceSettings").open=true;refreshVoice();}
    if(route==="discover")renderDiscover();
    if(route==="home")renderHomeShelf();
    if(route==="library")renderShelf();
    if(route==="listen")refreshPlayer();
    if(focusHeading)focus(heading);
  }
  function navigate(route,{backward=false,focusHeading=true,fromReader=false}={}){
    if(!ready)return false;
    const previous=state.current();
    if(backward)route=state.back();else if(!state.go(route))return false;
    if(previous==="voices"&&route!=="voices")stopPreview();
    if(!fromReader&&(route==="write"||route==="listen")){
      applying=true;try{view(route==="write");}finally{applying=false;}
    }
    announce("");render(focusHeading);return true;
  }
  async function openStory(id,route){
    if(!ready||opening)return;
    const origin=state.current();opening=true;renderDiscover();refreshVoice();renderHomeShelf();renderShelf();announce("Opening saved story…");
    try{
      if(book?.id!==id)await selectBook(id);
      if(book?.id!==id)throw Error("Story not available.");
      if(state.current()===origin)navigate(route);
    }catch{announce("Could not open the story. Try selecting it again.");}
    finally{opening=false;renderDiscover();refreshVoice();renderHomeShelf();renderShelf();}
  }
  function startWriting(){if(!ready)return;get("newBook").click();focus(get("title"));}
  function openImport(){if(!navigate("library"))return;get("sr-import").open=true;focus(get("sr-import-file"));}
  function makeVoices(){
    const cards=get("sr-voice-cards");cards.replaceChildren();
    for(const [id,label] of Object.entries(names)){
      const card=doc.createElement("article"),title=doc.createElement("h3"),preview=doc.createElement("button"),use=doc.createElement("button"),status=doc.createElement("p"),actions=doc.createElement("div");
      card.className="sr-voice-card";title.textContent=label;actions.className="sr-route-actions";
      preview.type=use.type="button";preview.textContent="Preview voice";preview.dataset.srVoicePreview=id;
      status.setAttribute("role","status");use.dataset.srUseVoice=id;use.textContent="Use as narrator";
      preview.onclick=()=>{if(ready)sampleVoice(true,{voice:id,button:preview,status});};
      use.onclick=()=>{if(!ready||!book||opening)return;const field=get("voice");field.value=id;field.dispatchEvent(new Event("change"));refreshVoice();status.textContent="Narrator selected for this story. "+savedMessage();};
      actions.append(preview,use);card.append(title,actions,status);cards.append(card);
    }
    refreshVoice();
  }
  for(const button of buttons())button.addEventListener("click",()=>navigate(button.dataset.srRoute));
  for(const button of doc.querySelectorAll("[data-sr-go]"))button.addEventListener("click",()=>navigate(button.dataset.srGo));
  back.addEventListener("click",()=>navigate(state.current(),{backward:true}));
  get("sr-home-new").addEventListener("click",startWriting);
  get("sr-home-import").addEventListener("click",openImport);
  get("sr-discover-import").addEventListener("click",openImport);
  get("sr-open-story-listen").addEventListener("click",()=>openStory(get("books").value,"listen"));
  get("sr-open-story-edit").addEventListener("click",()=>openStory(get("books").value,"write"));
  get("sr-discover-query").addEventListener("input",renderDiscover);
  doc.querySelector(".mast a")?.addEventListener("click",e=>{e.preventDefault();navigate("help");});
  doc.addEventListener("sr-reader-view",e=>{if(!applying&&ready)navigate(e.detail,{fromReader:true,focusHeading:false});});
  doc.addEventListener("sr-library-selection",()=>{if(ready){renderDiscover();refreshVoice();refreshPlayer();if(state.current()==="home")renderHomeShelf();if(state.current()==="library")renderShelf();}});
  get("voice").addEventListener("change",()=>{refreshVoice();refreshPlayer();});
  const observer=new doc.defaultView.MutationObserver(()=>{if(ready){renderDiscover();refreshVoice();refreshPlayer();if(state.current()==="home")renderHomeShelf();if(state.current()==="library")renderShelf();}});
  observer.observe(get("books"),{childList:true,subtree:true,characterData:true});
  function initialise(){if(ready)return;ready=true;makeVoices();render(false);}
  doc.addEventListener("sr-library-ready",initialise,{once:true});
  if(doc.defaultView.srLibraryReady)initialise();else render(false);
  return {navigate,state};
}
if(typeof document!=="undefined")installStoryNavigation(document);
if(typeof module!=="undefined")module.exports={SR_ROUTES,srRouteVisible,srSearchBooks,createStoryNavigation};
