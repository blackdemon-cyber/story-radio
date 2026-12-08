const test=require('node:test'),assert=require('node:assert/strict');
const {splitStoryChapters,normaliseStoryText,storyPlainText,safeStoryFilename,archivePath,srCrc32,readZipDirectory,parseStoryFile}=require('../reader/story-files.js');
test('plain text chapters and Markdown headings',()=>{
  assert.deepEqual(splitStoryChapters('Chapter 1\nHello\nChapter 2\nWorld'),[{title:'Chapter 1',text:'Hello'},{title:'Chapter 2',text:'World'}]);
  assert.deepEqual(splitStoryChapters('# Opening\nFirst\n## Next\nSecond',true),[{title:'Opening',text:'First'},{title:'Next',text:'Second'}]);
  assert.equal(splitStoryChapters('Hello')[0].text,'Hello');
});
test('reject empty, binary, unsupported and malformed UTF-8',async()=>{
  assert.throws(()=>normaliseStoryText('a\0b'));assert.throws(()=>splitStoryChapters(' '));
  await assert.rejects(parseStoryFile('a.txt',new Uint8Array([255])));
  await assert.rejects(parseStoryFile('a.exe',new Uint8Array([65])));
  await assert.rejects(parseStoryFile('a.pdf',new Uint8Array(0)));
  await assert.rejects(parseStoryFile('a.epub',new Uint8Array([65,66])));
});
test('Unicode plain text and export',async()=>{
  const story=await parseStoryFile('A.txt',new TextEncoder().encode('你好\r\nWorld'));
  assert.equal(story.title,'A');assert.equal(story.chapters[0].text,'你好\nWorld');
  assert.equal(storyPlainText('A',story.chapters),'A\n\nChapter 1\n\n你好\nWorld\n');
  assert.equal(safeStoryFilename('a/b:c'),'a_b_c.txt');assert.equal(safeStoryFilename('CON'),'_CON.txt');
});
test('archive traversal and CRC',()=>{
  assert.equal(archivePath('OPS/book.opf','text/ch1.xhtml'),'OPS/text/ch1.xhtml');
  assert.equal(archivePath('OPS/book.opf','../chapter.xhtml'),'chapter.xhtml');
  for(const href of ['../../x','https://x','/file','%2e%2e/%2e%2e/x'])assert.throws(()=>archivePath('OPS/book.opf',href));
  assert.equal(srCrc32(new Uint8Array([49,50,51,52,53,54,55,56,57])),0xcbf43926);
  assert.throws(()=>readZipDirectory(new Uint8Array([0,1])));
});
test('narrate sentences beginning with Part and Book while retaining numbered headings',()=>{
  const body='Part one of the plan was simple.\nBook I borrowed from Sam sat unread.';
  assert.deepEqual(splitStoryChapters(body+'\nChapter IV — Arrival\nHello'),[
    {title:'Chapter 1',text:body},{title:'Chapter IV — Arrival',text:'Hello'}
  ]);
});
