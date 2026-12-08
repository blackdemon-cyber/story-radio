const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../hosted/dist/reader.js'),'utf8');
function reader({allow=false,local=false,workers=true}={}){
 const elements=new Map(),spoken=[],prompts=[];let decision=allow;
 function el(id){if(!elements.has(id)){const e={value:id==='rate'?'1':id==='story'?'A private story.':'',style:{},dataset:{},options:[],classList:{toggle(){}},append(x){if(x.options)this.options.push(...x.options);else if(x.value!==undefined)this.options.push(x);},replaceChildren(){this.options=[];this.value='';},add(x){this.options.push(x);},canPlayType(){return 'probably';},pause(){},play(){return Promise.resolve();},removeAttribute(){},load(){}};elements.set(id,e);}return elements.get(id);}
 const voices=[{voiceURI:'test-voice',name:'Test voice',lang:'en',localService:local}];
 const synth={getVoices:()=>voices,speak:u=>spoken.push(u.text),cancel(){},addEventListener(){}};
 const sandbox={document:{getElementById:el,createElement:tag=>({style:{},options:tag==='optgroup'?[]:undefined,append(x){this.options?.push(x);}})},window:{speechSynthesis:synth,SpeechSynthesisUtterance:function(t){this.text=t;},addEventListener(){}},SpeechSynthesisUtterance:function(t){this.text=t;},Option:function(label,value){this.text=label;this.value=value;},confirm:m=>{prompts.push(m);return decision;},clearTimeout(){},setTimeout(){return 1;},console};
 if(workers)sandbox.Worker=function(){};
 const ctx=vm.createContext(sandbox);vm.runInContext(code,ctx);
 return {el,spoken,prompts,run:s=>vm.runInContext(s,ctx),allow:x=>{decision=x;},play:()=>el('play').onclick(),choose:value=>{el('voice').value=value;el('voice').onchange();}};
}
test('failed lightweight narration never silently sends story text to browser default voice',()=>{
 const r=reader();r.choose('builtin-f3');r.run('state="playing";fallback(generation)');
 assert.equal(r.spoken.length,0);assert.equal(r.prompts.length,0);assert.match(r.el('status').textContent,/device voice|choose another/i);
});
test('declining explicit browser voice consent blocks private text, even on retry',()=>{
 const r=reader();r.choose('test-voice');r.play();r.play();assert.equal(r.spoken.length,0);assert.equal(r.prompts.length,2);
});
test('consent allows selected voice but does not carry over to another chapter or voice',()=>{
 const r=reader({allow:true});r.choose('test-voice');r.play();assert.deepEqual(r.spoken,['A private story.']);assert.equal(r.prompts.length,1);
 r.el('story').value='Another private chapter.';r.run('reset();speak()');assert.equal(r.spoken.length,1);assert.equal(r.prompts.length,1);
 r.allow(false);r.play();assert.equal(r.spoken.length,1);assert.equal(r.prompts.length,2);
});
test('device default needs explicit consent even on a browser without workers',()=>{
 const r=reader({workers:false});r.choose('');r.play();assert.equal(r.spoken.length,0);assert.equal(r.prompts.length,1);
});
test('device voice labelled local still requires explicit choice; accepted consent enables speech',()=>{
 const r=reader({allow:true,local:true});r.choose('test-voice');r.play();assert.equal(r.prompts.length,1);assert.equal(r.spoken.length,1);
});
