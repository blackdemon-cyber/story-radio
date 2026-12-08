const byId = id => document.getElementById(id);
const story = byId('story'), voice = byId('voice'), rate = byId('rate');
const play = byId('play'), stop = byId('stop'), wave = byId('wave');
const synth = window.speechSynthesis;
const media = byId('narration');
const AudioEngine = typeof Worker !== 'undefined' && !!media.canPlayType('audio/wav');
const supported = Boolean(AudioEngine || (synth && window.SpeechSynthesisUtterance));
const narrators = [
  ['af_heart', 'Heart · American woman'], ['am_michael', 'Michael · American man'],
  ['bf_emma', 'Emma · British woman'], ['bm_george', 'George · British man'],
  ['af_bella', 'Bella · American woman'], ['am_puck', 'Puck · American man']
];
let sampleAudio, mediaUrl, timer, primed = false;
// Device speech may use a remote provider, even when a browser labels it local.
// Consent is deliberately kept in memory and scoped to the current chapter text and voice.
let deviceVoiceConsent=null;
function deviceSpeechAllowed(){return !!(deviceVoiceConsent&&deviceVoiceConsent.text===story.value&&deviceVoiceConsent.voice===voice.value);}
function requestDeviceSpeech(){
  if(deviceSpeechAllowed())return true;
  if(!synth||!window.SpeechSynthesisUtterance)return false;
  if(!confirm('Use this browser/device voice for this chapter? Your device or browser may send the chapter text to an external speech provider. Choose Cancel to keep your text private and select a built-in narrator.'))return false;
  deviceVoiceConsent={text:story.value,voice:voice.value};return true;
}
const engines = {};
function neural() { return voice.value.startsWith('neural-'); }
function updateVoiceActions() {
  byId('preview').disabled = !neural();
  byId('shuffle').disabled = !AudioEngine;
  byId('voice-note').textContent = neural() ? 'First story playback downloads about 115 MB. Preview a voice first or use Wi-Fi.' : '';
}
function stopPreview() {
  if (sampleAudio) { sampleAudio.pause(); sampleAudio = null; }
  byId('preview').textContent = 'Preview voice';
}
function previewVoice() {
  if (sampleAudio) { stopPreview(); return; }
  if (state === 'playing') {
    cancel();
    state = 'paused';
    render('Story paused');
  }
  const sample = new Audio('neural/' + voice.value.slice(7) + '.mp3');
  sampleAudio = sample;
  byId('preview').textContent = 'Stop preview';
  sample.onended = () => { if (sampleAudio === sample) stopPreview(); };
  sample.play().catch(() => {
    if (sampleAudio === sample) { stopPreview(); render('Preview unavailable. Please try again.'); }
  });
}
byId('preview').onclick = previewVoice;
byId('shuffle').onclick = () => {
  const pool = narrators.filter(([id]) => 'neural-' + id !== voice.value);
  if (state === 'playing') { cancel(); state = 'paused'; render('Story paused'); }
  stopPreview();
  voice.value = 'neural-' + pool[Math.floor(Math.random() * pool.length)][0];
  updateVoiceActions();
  previewVoice();
};
function builtin() { return voice.value.startsWith('builtin-'); }
function clearTimer() { clearTimeout(timer); }
function watch(ticket, ms, fn) {
  clearTimer();
  timer = setTimeout(() => { if (generation === ticket) fn(); }, ms);
}
let prepared, fraction=0, preparing=false;
function durationSeconds() {
  return mediaUrl && Number.isFinite(media.duration) ? media.duration : wordCount*60/(155*Number(rate.value));
}
function updatePosition() {
  const total=durationSeconds();
  const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  byId('seek').value=Math.round(fraction*1000);
  byId('position').textContent=clock(total*fraction)+' / '+clock(total);
  byId('seek').disabled=!wordCount;
  byId('back').disabled=!wordCount || fraction<=0;
  byId('forward').disabled=!wordCount || fraction>=1;
}
media.ontimeupdate=()=>{
  if(mediaUrl && media.readyState>=1 && Number.isFinite(media.duration) && media.duration>0) {
    fraction=media.currentTime/media.duration;
    updatePosition();
  }
};
function primeMedia() {
  if (primed || mediaUrl) return;
  primed=true;
  media.src='unlock.wav';
  media.play().catch(()=>{ primed=false; });
}
function fallback(ticket) {
  if (ticket !== generation) return;
  const natural=neural();
  cancel();
  if (natural) {
    voice.value='builtin-f3'; updateVoiceActions();
    speak('AI narrator unavailable. Preparing the lightweight voice…');
  } else if (builtin() && synth) {
    deviceVoiceConsent=null;state='paused';
    render('Built-in narrator unavailable. Choose another narrator, or select a device voice and tap Resume to review privacy consent.');
  } else {
    state='paused'; render('Audio could not start. Choose another narrator and tap Resume.');
  }
}
function startMedia(ticket) {
  state='playing';
  render('Starting audio…');
  media.onplaying=() => {
    if (ticket!==generation) return;
    clearTimer(); render('Reading chapter');
  };
  media.onended=() => {
    if (ticket!==generation) return;
    cancel(); offset=chunks.length; speak();
  };
  media.onerror=()=>fallback(ticket);
  watch(ticket,12000,()=>fallback(ticket));
  media.play().catch(error => {
    if (ticket!==generation) return;
    clearTimer();
    if (error.name==='NotAllowedError') {
      state='paused'; render('Audio ready. Tap Resume to hear the chapter.');
    } else fallback(ticket);
  });
}
async function playBuiltin() {
  const ticket=generation, type=neural()?'neural':'classic';
  const text=story.value, selected=voice.value, speed=Number(rate.value);
  const useTrack=blob=>{
    if(ticket!==generation) return;
    const start=fraction;
    mediaUrl=URL.createObjectURL(blob);
    media.onloadedmetadata=()=>{ if(ticket===generation) { media.currentTime=start*media.duration; updatePosition(); } };
    media.src=mediaUrl; media.volume=1; media.muted=false; startMedia(ticket);
  };
  if(prepared && prepared.text===text && prepared.voice===selected && prepared.speed===speed) {
    useTrack(prepared.blob); return;
  }
  preparing=true;
  let cache,key;
  try {
    const identity=new TextEncoder().encode(JSON.stringify([selected,speed,text]));
    const digest=await crypto.subtle.digest('SHA-256',identity);
    const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    key=new URL('chapter-cache/'+hash,document.baseURI).href;
    cache=await caches.open('story-radio-chapter-audio-v1');
    const hit=await cache.match(key);
    if(hit && ticket===generation) {
      const blob=await hit.blob();
      if(ticket!==generation) return;
      preparing=false; prepared={text,voice:selected,speed,blob};
      if(state==='playing') useTrack(blob);
      return;
    }
  } catch { /* Private browsing can disable persistent audio caching. */ }
  if(ticket!==generation) return;
  const worker=engines[type] ||= type==='neural'
    ? new Worker('neural/worker.mjs',{type:'module'})
    : new Worker('narration/worker.js');
  const failed=()=>{
    if(ticket!==generation) return;
    worker.terminate(); delete engines[type]; fallback(ticket);
  };
  const units=narrationUnits(text), parts=[];
  let index=0, hz=0;
  const request=()=>{
    if(state==='playing') render('Preparing chapter audio · '+Math.floor(100*index/units.length)+'%');
    watch(ticket,120000,failed);
    worker.postMessage({id:ticket,text:units[index].text,variant:selected.slice(neural()?7:8),rate:speed});
  };
  worker.onerror=failed;
  worker.onmessage=({data})=>{
    if(data.id!==generation) return;
    if(data.error) {failed();return;}
    if(data.status) {
      if(state==='playing' && data.status.startsWith('Loading')) render(data.status);
      watch(ticket,120000,failed);return;
    }
    try {
      const part=chapterPart(data,index+1<units.length ? units[index].pause/speed : 0);
      if(hz && hz!==part.hz) throw Error('Inconsistent sample rate');
      hz=part.hz; parts.push(part.blob);
      if(++index<units.length) {request();return;}
      clearTimer();
      const blob=chapterWave(parts,hz);
      prepared={text,voice:selected,speed,blob};
      preparing=false;
      if(state==='playing') useTrack(blob);
      if(cache && key) void (async()=>{
        await cache.put(key,new Response(blob));
        const keys=await cache.keys();
        await Promise.all(keys.slice(0,Math.max(0,keys.length-3)).map(k=>cache.delete(k)));
      })().catch(()=>{});
    } catch {failed();}
  };
  request();
}
let state = 'idle', offset = 0, generation = 0, current = null, voices = [];
let chunks = [], wordCount = 0;

for (let i = 0; i < 49; i++) {
  const bar = document.createElement('i');
  bar.style.height = (4 + 43 * Math.abs(Math.sin(i * .22) * Math.cos(i * .76))) + 'px';
  bar.style.animationDelay = (-i * .13) + 's';
  wave.append(bar);
}
function render(message) {
  const count = wordCount;
  byId('words').textContent = count.toLocaleString() + (count === 1 ? ' word' : ' words');
  byId('duration').textContent = Math.ceil(count / (155 * Number(rate.value))) + ' min listen';
  byId('speed').textContent = Number(rate.value) + '×';
  byId('status').textContent = supported ? message : 'Speech playback is unavailable in this browser.';
  wave.classList.toggle('active', state === 'playing');
  play.disabled = !supported || !count;
  stop.disabled = state === 'idle';
  updatePosition();
  play.textContent = state === 'playing' ? 'Ⅱ　Pause' : state === 'paused' ? '▶　Resume' : '▶　Read aloud';
}
function cancel() {
  stopPreview();
  generation++; preparing=false;
  clearTimer();
  media.onended=media.onerror=media.onplaying=media.onloadedmetadata=null;
  media.pause();
  if (mediaUrl) { media.removeAttribute('src'); media.load(); URL.revokeObjectURL(mediaUrl); mediaUrl=null; }
  if (current && synth) synth.cancel();
  current = null;
}
function reset() {
  deviceVoiceConsent=null;
  cancel();
  state = 'idle';
  offset = 0; fraction=0;
  chunks=splitText(story.value);
  wordCount=story.value.trim().split(/\s+/u).filter(Boolean).length;
  render(story.value.trim() ? 'Ready to listen' : 'Waiting for a story');
}
function splitText(text) {
  const result = [];
  let rest = text.trim();
  while (rest) {
    const head = rest.slice(0,180);
    const sentence = head.match(/^.*?[.!?。！？](?:[”’"']+)?(?=\s|$)|^.*?\n/u);
    let length = sentence ? sentence[0].length : head.length;
    if (!sentence && rest.length > length) {
      const lastSpace = head.search(/\s+\S*$/u);
      if (lastSpace > 0) length = lastSpace;
      else if (/[\uD800-\uDBFF]/u.test(head.slice(-1))) length--;
    }
    result.push(rest.slice(0,length));
    rest = rest.slice(length).trimStart();
  }
  return result;
}
function speak(message) {
  if (offset >= chunks.length) {
    current = null;
    if (window.nextStoryChapter?.()) return;
    reset();
    render('Chapter finished');
    return;
  }
  const ticket = generation;
  if (builtin() || neural()) {
    state = 'playing';
    render(message || 'Preparing chapter audio…');
    playBuiltin().catch(()=>fallback(ticket));
    return;
  }
  // All callers, including auto-advance, seeking and settings changes, pass this guard.
  // Only an explicit Play/Resume click can grant consent; asynchronous fallback cannot.
  if(!deviceSpeechAllowed()){
    state='paused';render('Device voice requires consent for this chapter. Tap Resume to review, or choose a built-in narrator.');return;
  }
  const u = new SpeechSynthesisUtterance(chunks[offset]);
  current = u;
  u.voice = voices.find(v => v.voiceURI === voice.value) || null;
  if (u.voice) u.lang = u.voice.lang;
  u.rate = Number(rate.value);
  u.onend = () => {
    if (ticket !== generation) return;
    clearTimer(); current = null;
    offset++;
    speak();
  };
  u.onerror = () => {
    if (ticket !== generation) return;
    current = null;
    clearTimer();
    if (AudioEngine && voice.value === '') {
      voice.value = 'builtin-m3';
      state = 'paused';
      render('Device voice unavailable. Tap Resume for the built-in narrator.');
      return;
    }
    state = 'paused';
    render('Voice unavailable. Choose another voice and resume.');
  };
  state = 'playing';
  fraction=offset/chunks.length;
  u.onstart=()=>{ if(ticket===generation) { clearTimer(); render('Reading chapter'); } };
  render(message || 'Starting the device voice…');
  watch(ticket,12000,()=>{ cancel(); state='paused'; render('Device voice did not start. Select a built-in narrator.'); });
  synth.speak(u);
}
function refreshVoices() {
  const selected = voice.value;
  voices = synth ? synth.getVoices() : [];
  voice.replaceChildren();
  if (AudioEngine) {
    const group = document.createElement('optgroup');
    group.label = 'Natural AI narrators';
    for (const [id, label] of narrators) group.append(new Option(label, 'neural-' + id));
    voice.append(group);
  }
  if (synth) voice.add(new Option('Device default', ''));
  if (AudioEngine) {
    voice.add(new Option('Classic · built-in English', 'builtin-m3'));
    voice.add(new Option('Bright · built-in English', 'builtin-f3'));
    voice.add(new Option('Low · built-in English', 'builtin-m7'));
  }
  for (const v of voices) voice.add(new Option(v.name + ' · ' + v.lang, v.voiceURI));
  if ((selected || voice.dataset.ready) && [...voice.options].some(v => v.value === selected)) voice.value = selected;
  voice.dataset.ready = 'yes';
  updateVoiceActions();
}
refreshVoices();
if (synth) {
  synth.addEventListener('voiceschanged',()=>{
    deviceVoiceConsent=null;
    if(state==='playing'&&!builtin()&&!neural()){cancel();state='paused';render('Device voices changed. Tap Resume to review privacy consent.');}
    refreshVoices();
  });
}
function seekTo(value) {
  if(!chunks.length) return;
  fraction=Math.max(0,Math.min(.99999,value));
  if(mediaUrl && Number.isFinite(media.duration)) {media.currentTime=fraction*media.duration;updatePosition();return;}
  offset=Math.min(chunks.length-1,Math.floor(fraction*chunks.length));
  if((builtin()||neural()) && state==='playing') { updatePosition();return; }
  const resume=state==='playing';
  cancel();state='paused';render('Position selected');
  if(resume) speak();
}
byId('seek').onchange=e=>seekTo(Number(e.target.value)/1000);
byId('back').onclick=()=>seekTo(fraction-15/Math.max(1,durationSeconds()));
byId('forward').onclick=()=>seekTo(fraction+15/Math.max(1,durationSeconds()));
play.onclick = () => {
  stopPreview();
  if (state==='playing') {
    if (mediaUrl) { clearTimer(); media.pause(); } else if (!preparing) cancel();
    state='paused'; render('Paused');
  } else if (preparing) {
    state="playing"; render("Preparing chapter audio…");
  } else if (mediaUrl) {
    startMedia(generation);
  } else if (chunks.length) {
    if (neural() || builtin()) primeMedia();
    else if(!requestDeviceSpeech()) { state='paused';render('Device voice not authorised. Choose a built-in narrator or tap Resume to review consent.');return; }
    speak();
  }
};
story.oninput = reset;
stop.onclick = reset;
byId('sample').onclick = () => {
  if (story.value.trim() && !confirm('Replace the current story with the sample?')) return;
  story.value = 'The first time Ellis heard the radio speak, it was unplugged.\n\n“Take the next left,” it said.\n\nHe looked out at the rain. His bookshop had stood on a dead-end street for thirty years. But across the road, between the bakery and the old cinema, a narrow lane had appeared. Someone at the far end was waving.';
  story.dispatchEvent(new Event('input'));
};
rate.oninput = () => {
  byId('speed').textContent = Number(rate.value) + '×';
  byId('duration').textContent = Math.ceil(story.value.trim().split(/\s+/u).filter(Boolean).length / (155 * Number(rate.value))) + ' min listen';
};
function applySettings() {
  if (state === 'playing') { cancel(); speak(); } else if (mediaUrl || preparing) { cancel(); render('Paused'); }
}
rate.onchange = applySettings;
voice.onchange = () => { deviceVoiceConsent=null; stopPreview(); updateVoiceActions(); applySettings(); };
window.addEventListener('pagehide',reset);
reset();
