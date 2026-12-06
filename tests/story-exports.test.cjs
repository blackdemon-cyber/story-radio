const test=require('node:test'),assert=require('node:assert/strict');
const {buildStoryExport,srExportStory,srWrapPdf}=require('../reader/story-exports.js');
const {readZipDirectory,unzipStoryMember}=require('../reader/story-files.js');
const fixture={title:'A & B <Story>',chapters:[{title:'First',text:'Hello & goodbye.\n\n你好 🦆'},{title:'Second',text:'<script>alert(1)</script>'}]};
const decode=b=>new TextDecoder().decode(b);
test('TXT, Markdown and HTML exports preserve text and escape markup',async()=>{
 const txt=await buildStoryExport(fixture,'txt');assert.equal(txt.filename,'A & B _Story_.txt');assert.match(decode(txt.bytes),/你好 🦆/);
 const md=await buildStoryExport(fixture,'md');assert.match(decode(md.bytes),/## First/);assert.match(decode(md.bytes),/你好 🦆/);
 const html=await buildStoryExport(fixture,'html');assert.match(decode(html.bytes),/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.ok(!decode(html.bytes).includes('<script>'));
});
test('DOCX contains valid store-only package entries and escaped Unicode text',async()=>{
 const doc=await buildStoryExport(fixture,'docx'),entries=readZipDirectory(doc.bytes);
 for(const n of ['[Content_Types].xml','_rels/.rels','word/document.xml','word/styles.xml','word/_rels/document.xml.rels'])assert.ok(entries.has(n),n);
 const xml=await unzipStoryMember(doc.bytes,entries,'word/document.xml');
 assert.match(xml,/你好 🦆/);assert.match(xml,/&lt;script&gt;/);assert.ok(xml.indexOf('First')<xml.indexOf('Second'));
});
test('EPUB mimetype is first, stored, with manifest, navigation and spine order',async()=>{
 const epub=await buildStoryExport(fixture,'epub',{id:'00000000-0000-4000-8000-000000000001',modified:'2026-01-01T00:00:00Z'}),entries=readZipDirectory(epub.bytes);
 assert.equal([...entries.keys()][0],'mimetype');assert.equal(entries.get('mimetype').method,0);
 assert.equal(await unzipStoryMember(epub.bytes,entries,'mimetype'),'application/epub+zip');
 const opf=await unzipStoryMember(epub.bytes,entries,'EPUB/package.opf');
 assert.match(opf,/<itemref idref="c1"\/><itemref idref="c2"\/>/);
 const chapter=await unzipStoryMember(epub.bytes,entries,'EPUB/chapter-1.xhtml');assert.match(chapter,/你好 🦆/);
 assert.ok(entries.has('EPUB/nav.xhtml'));
});
test('validation prevents invalid output',async()=>{
 assert.throws(()=>srExportStory({chapters:[]}));assert.throws(()=>srExportStory({chapters:[{text:'\0'}]}));
 await assert.rejects(buildStoryExport(fixture,'exe'));
 await assert.rejects(buildStoryExport(fixture,'pdf',{pdfLib:{}}),/not included/);
});
test('PDF wraps long words and lines without losing letters',()=>{
 const lines=srWrapPdf('abcdefghijk\nsecond',5,{widthOfTextAtSize:s=>s.length},11);assert.deepEqual(lines,['abcde','fghij','k','secon','d']);
});
test('real bundled PDF generation and unsupported characters',async()=>{
 const lib=require('../reader/pdf-export/pdf-lib.min.js');
 const s={title:'A story',chapters:[{title:'Opening',text:'A first line.\n'+('A sentence for testing page breaks. '.repeat(600))}]};
 const result=await buildStoryExport(s,'pdf',{pdfLib:lib});assert.equal(decode(result.bytes.subarray(0,5)),'%PDF-');
 const doc=await lib.PDFDocument.load(result.bytes);assert.equal(doc.getTitle(),s.title);assert.ok(doc.getPageCount()>1);
 await assert.rejects(buildStoryExport(fixture,'pdf',{pdfLib:lib}),/cannot display/);
});
