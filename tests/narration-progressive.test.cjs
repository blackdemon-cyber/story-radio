const assert=require('node:assert/strict');
const N=require('../reader/narration-progressive.js');

// Layout matches read(): every group except the last is followed by its pause.
const hz=1000;
const groups=N.layout([500,300,200],[0.24,0.42,1.5],hz,3);
assert.deepEqual(groups,[{start:0,end:500,pauseEnd:740},{start:740,end:1040,pauseEnd:1460},{start:1460,end:1660,pauseEnd:1660}]);
// While generation is incomplete, the last ready group still carries its pause.
assert.deepEqual(N.layout([500],[0.24,0.42,1.5],hz,3),[{start:0,end:500,pauseEnd:740}]);

assert.equal(N.locate(groups,hz,0),0);
assert.equal(N.locate(groups,hz,0.739),0);
assert.equal(N.locate(groups,hz,0.74),1);
assert.equal(N.locate(groups,hz,1.659),2);
assert.equal(N.locate(groups,hz,1.66),-1,'beyond prepared audio');
assert.equal(N.locate(groups,hz,-5),0);

// Segments are bounded by duration and group count.
assert.deepEqual(N.segmentRange(groups,hz,1),{from:1,to:3,startSample:740,endSample:1660});
assert.equal(N.segmentRange(groups,hz,3),null);
const many=N.layout(Array(50).fill(1000),Array(50).fill(0),hz,50);
assert.equal(N.segmentRange(many,hz,0).to,N.SEGMENT_MAX_GROUPS);
const long=N.layout(Array(5).fill(40000),Array(5).fill(0),hz,5);
assert.equal(N.segmentRange(long,hz,0).to,1,'a segment never grows past the duration bound after its first group');

// Adaptive policy.
const base={complete:false,bufferedSeconds:30,remainingChars:1000,nextGroupChars:200,msPerChar:10,measuredThisRun:true,audioSecondsPerChar:0.06,rate:1};
assert.equal(N.adaptiveDecision({...base,msPerChar:0}).play,false,'waits without a measured rate');
assert.equal(N.adaptiveDecision({...base,bufferedSeconds:0}).play,false);
assert.equal(N.adaptiveDecision({...base,complete:true,bufferedSeconds:0}).play,true);
assert.equal(N.adaptiveDecision(base).play,true,'fast generation starts early');
// Slower than real time (130 ms/char, 0.06 s audio/char) must wait for a large buffer.
assert.equal(N.adaptiveDecision({...base,msPerChar:130}).reason,'next-group');
assert.equal(N.adaptiveDecision({...base,msPerChar:130,bufferedSeconds:60}).reason,'chapter-end');
assert.equal(N.adaptiveDecision({...base,msPerChar:130,bufferedSeconds:200}).play,true);
// Faster playback consumes the buffer sooner, so it needs more prepared audio.
assert.equal(N.adaptiveDecision({...base,msPerChar:30,bufferedSeconds:40}).play,true);
assert.equal(N.adaptiveDecision({...base,msPerChar:30,bufferedSeconds:40,rate:3}).play,false);
// A prior (unmeasured) rate uses a wider margin.
assert.equal(N.adaptiveDecision({...base,msPerChar:70,bufferedSeconds:40,measuredThisRun:true}).play,true);
assert.equal(N.adaptiveDecision({...base,msPerChar:70,bufferedSeconds:40,measuredThisRun:false}).play,false);
console.log('narration-progressive unit tests passed');
