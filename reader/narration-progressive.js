/* Progressive narration: pure planning and timing helpers (no DOM, no audio).
   Experimental and off by default. The chapter plan (spokenGroups) and the final recording are unchanged:
   positions computed here are positions in the final WAV, so saved listening positions stay compatible. */
(function(root){
  'use strict';
  const SEGMENT_MAX_SECONDS=60, SEGMENT_MAX_GROUPS=20;

  // Sample offsets of each spoken group in the final recording. Group i occupies [start,end) and is
  // followed by its pause (except the last group), exactly as read() lays out the WAV parts.
  function layout(clipSamples,pauseSeconds,hz,totalGroups){
    const groups=[];let at=0;
    for(let i=0;i<clipSamples.length;i++){
      const pause=i+1<totalGroups?Math.round(pauseSeconds[i]*hz):0;
      groups.push({start:at,end:at+clipSamples[i],pauseEnd:at+clipSamples[i]+pause});
      at+=clipSamples[i]+pause;
    }
    return groups;
  }

  // Index of the ready group that contains chapter time t (seconds), or -1 if t is not prepared yet.
  function locate(groups,hz,t){
    const sample=Math.max(0,Math.floor(t*hz));
    for(let i=0;i<groups.length;i++)if(sample<groups[i].pauseEnd)return i;
    return -1;
  }

  // Consecutive ready groups from `from`, bounded in audio length and count so buffers stay small.
  function segmentRange(groups,hz,from){
    if(from>=groups.length)return null;
    let to=from+1;
    while(to<groups.length && to-from<SEGMENT_MAX_GROUPS && (groups[to].pauseEnd-groups[from].start)/hz<=SEGMENT_MAX_SECONDS)to++;
    return {from,to,startSample:groups[from].start,endSample:groups[to-1].pauseEnd};
  }

  // Adaptive start/resume decision. Returns {play, reason}. It never promises uninterrupted playback:
  // it estimates whether prepared audio, played at `rate`, outlasts the remaining generation, with margins
  // for cold start and measurement noise. Without a measured generation rate it waits.
  function adaptiveDecision(s){
    const rate=s.rate>0?s.rate:1;
    if(s.complete)return {play:true,reason:'complete'};
    if(!(s.bufferedSeconds>0))return {play:false,reason:'nothing-ready'};
    if(!(s.msPerChar>0))return {play:false,reason:'no-rate'};
    const margin=s.measuredThisRun?1.25:1.6, fixed=2;
    const remainingGenS=s.remainingChars*s.msPerChar/1000*margin;
    const nextGenS=s.nextGroupChars*s.msPerChar/1000*margin;
    const remainingAudioS=s.remainingChars*(s.audioSecondsPerChar>0?s.audioSecondsPerChar:0);
    const playableNow=s.bufferedSeconds/rate;
    // The next group must be ready before the buffered audio runs out...
    if(playableNow<nextGenS+fixed)return {play:false,reason:'next-group'};
    // ...and, at the measured rates, generation must keep ahead of playback to the end of the chapter.
    if((s.bufferedSeconds+remainingAudioS)/rate<remainingGenS+fixed)return {play:false,reason:'chapter-end'};
    return {play:true,reason:'ahead'};
  }

  const api={SEGMENT_MAX_SECONDS,SEGMENT_MAX_GROUPS,layout,locate,segmentRange,adaptiveDecision};
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.StoryNarration=api;
})(typeof globalThis!=='undefined'?globalThis:this);
