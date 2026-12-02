const module = {exports:{}};
importScripts('ESpeak.js');
const engine = module.exports;
function require() { return engine; }
importScripts('index.js');
const speech = module.exports;
async function load(name) {
  const response = await fetch(name);
  if (!response.ok) throw Error('Voice file unavailable');
  return response.json();
}
const ready = Promise.all([load('mespeak_config.json'),load('en-us.json')]).then(([config, voice]) => {
  speech.loadConfig(config);
  speech.loadVoice(voice);
});
onmessage = async ({data}) => {
  try {
    await ready;
    const wav = speech.speak(data.text,{rawdata:true, variant:data.variant, speed:Math.round(data.rate*155)});
    if (!wav || !wav.byteLength) throw Error('No audio');
    postMessage({id:data.id,wav},[wav]);
  } catch { postMessage({id:data.id,error:true}); }
};
