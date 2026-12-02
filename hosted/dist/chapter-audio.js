// Keep punctuation within synthesis requests. Prefer paragraph or sentence ends.
function narrationUnits(text) {
  const units = [];
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('en', {granularity:'sentence'}) : null;
  for (const paragraph of text.trim().split(/\n\s*\n/u)) {
    const sentences = segmenter
      ? Array.from(segmenter.segment(paragraph), s => s.segment)
      : paragraph.match(/[^.!?]+[.!?]*|[.!?]+/gu) || [];
    let group = '';
    for (let sentence of sentences) {
      if (group.length + sentence.length > 340 && group.trim()) {
        units.push({text:group.trim(), pause:.24}); group='';
      }
      while (sentence.length > 340) {
        const head=sentence.slice(0,340);
        const at=head.search(/\s+\S*$/u);
        const cut=at>0 ? at : head.length - Number(/[\uD800-\uDBFF]$/u.test(head));
        units.push({text:sentence.slice(0,cut),pause:.035});
        sentence=sentence.slice(cut).trimStart();
      }
      group+=sentence;
    }
    if (group.trim()) units.push({text:group.trim(),pause:.45});
  }
  return units;
}

function pcmFromWave(buffer) {
  const view=new DataView(buffer);
  const tag=i=>String.fromCharCode(...new Uint8Array(buffer,i,4));
  let hz=0;
  for(let i=12;i+8<=buffer.byteLength;) {
    const size=view.getUint32(i+4,true), start=i+8;
    if(tag(i)==='fmt ') {
      if(view.getUint16(start,true)!==1 || view.getUint16(start+2,true)!==1 || view.getUint16(start+14,true)!==16) throw Error('Unsupported WAV format');
      hz=view.getUint32(start+4,true);
    }
    if(tag(i)==='data' && hz) {
      const length=Math.floor(Math.min(size,buffer.byteLength-start)/2);
      return {hz,samples:new Int16Array(buffer,start,length)};
    }
    i=start+size+(size%2);
  }
  throw Error('Incomplete WAV');
}

function chapterPart(data,pause) {
  let hz, samples;
  if(data.pcm) {
    hz=data.sampleRate;
    samples=Int16Array.from(data.pcm,x=>Math.round(32767*Math.max(-1,Math.min(1,x))));
  } else ({hz,samples}=pcmFromWave(data.wav));
  let left=0,right=samples.length;
  while(left<right && Math.abs(samples[left])<16) left++;
  while(right>left && Math.abs(samples[right-1])<16) right--;
  const fringe=Math.floor(hz*.015);
  const body=samples.subarray(Math.max(0,left-fringe), Math.min(samples.length,right+fringe));
  const silence=new Int16Array(Math.round(hz*pause));
  return {hz,blob:new Blob([body,silence])};
}

function chapterWave(parts,hz) {
  const bytes=parts.reduce((n,p)=>n+p.size,0), header=new ArrayBuffer(44);
  if(bytes>0xffffffff-36) throw Error('Chapter exceeds WAV size limit');
  const d=new DataView(header);
  const tag=(at,s)=>[...s].forEach((c,i)=>d.setUint8(at+i,c.charCodeAt(0)));
  tag(0,'RIFF');d.setUint32(4,bytes+36,true);tag(8,'WAVE');tag(12,'fmt ');
  d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);
  d.setUint32(24,hz,true);d.setUint32(28,hz*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);
  tag(36,'data');d.setUint32(40,bytes,true);
  return new Blob([header,...parts],{type:'audio/wav'});
}
