const test=require('node:test');
const assert=require('node:assert/strict');
const {reorderStoryChapters}=require('../reader/writing-order.js');
test('chapter ordering preserves IDs, objects and original array',()=>{const chapters=[{id:'a'},{id:'b'},{id:'c'}];assert.deepEqual(reorderStoryChapters(chapters,'b',-1).map(c=>c.id),['b','a','c']);assert.deepEqual(reorderStoryChapters(chapters,'b',1).map(c=>c.id),['a','c','b']);assert.deepEqual(chapters.map(c=>c.id),['a','b','c']);assert.equal(reorderStoryChapters(chapters,'b',1)[2],chapters[1]);});
test('invalid or out-of-bounds movement is rejected',()=>{const rows=[{id:'a'},{id:'b'}];assert.equal(reorderStoryChapters(rows,'a',-1),null);assert.equal(reorderStoryChapters(rows,'b',1),null);assert.equal(reorderStoryChapters(rows,'missing',1),null);assert.equal(reorderStoryChapters(rows,'a',2),null);});
