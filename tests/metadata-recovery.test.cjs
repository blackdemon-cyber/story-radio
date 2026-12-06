const test=require('node:test'),assert=require('node:assert/strict');
const {createMetadataRecovery}=require('../reader/metadata-recovery.js');
test('failed metadata is retained until successful retry',()=>{
 const ledger=createMetadataRecovery(),a=ledger.begin('a',{title:'New title',chapters:[{id:'c'}]});
 assert.ok(ledger.settle(a,false));assert.ok(ledger.failed.has('a'));assert.equal(ledger.entries.get('a').snapshot.title,'New title');
 const b=ledger.begin('a',{title:'New title',chapters:[{id:'c'}]});assert.ok(ledger.failed.has('a'));assert.ok(b.inFlight);
 ledger.settle(b,true);assert.ok(!ledger.failed.has('a'));assert.ok(!ledger.entries.has('a'));
});
test('stale transaction outcomes cannot overwrite newer metadata',()=>{
 const ledger=createMetadataRecovery(),first=ledger.begin('a',{title:'Old'}),second=ledger.begin('a',{title:'New'});
 assert.equal(ledger.settle(first,false),false);assert.equal(ledger.entries.get('a').snapshot.title,'New');
 ledger.settle(second,false);assert.equal(ledger.settle(first,true),false);assert.ok(ledger.failed.has('a'));
});
test('failed metadata from different stories survives switching',()=>{
 const ledger=createMetadataRecovery(),a=ledger.begin('a',{title:'A'}),b=ledger.begin('b',{title:'B'});
 ledger.settle(a,false);ledger.settle(b,true);assert.ok(ledger.failed.has('a'));assert.equal(ledger.entries.get('a').snapshot.title,'A');assert.ok(!ledger.entries.has('b'));
});
