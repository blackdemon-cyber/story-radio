/* Document exporters. All generated files stay on the user's device. */
const SR_EXPORT_LIMIT=4*1024*1024;
const SR_EXPORT_TYPES={txt:"text/plain;charset=utf-8",md:"text/markdown;charset=utf-8",html:"text/html;charset=utf-8",epub:"application/epub+zip",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",pdf:"application/pdf"};
function srExportStory(raw){
  if(!raw||!Array.isArray(raw.chapters)||!raw.chapters.length||raw.chapters.length>1000)throw Error("Choose a saved story with 1–1000 chapters.");
  const string=(x,fallback="")=>{const s=String(x??fallback).replace(/\r\n?/g,"\n");if(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(s)||/[\uD800-\uDFFF]/u.test(s))throw Error("The story contains invalid document characters. Correct them before exporting.");return s;};
  const story={title:string(raw.title,"Untitled story").trim()||"Untitled story",chapters:raw.chapters.map((c,i)=>({title:string(c.title,"Chapter "+(i+1)).trim()||"Chapter "+(i+1),text:string(c.text)}))};
  const size=story.title.length+story.chapters.reduce((n,c)=>n+c.title.length+c.text.length,0);
  if(size>SR_EXPORT_LIMIT)throw Error("Story is too large for one document export. Divide it into smaller stories.");
  return story;
}
function srEscapeXml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));}
function srMarkdownLiteral(s){return String(s).replace(/[\\\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/g,c=>"\\"+c);}
function srMarkdown(s){return "# "+srMarkdownLiteral(s.title.replace(/\n/g," "))+"\n\n"+s.chapters.map(c=>"## "+srMarkdownLiteral(c.title.replace(/\n/g," "))+"\n\n"+c.text.split("\n").map(srMarkdownLiteral).join("\n")).join("\n\n")+"\n";}
function srHtml(s){return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+srEscapeXml(s.title)+'</title><style>body{font-family:system-ui,sans-serif;max-width:42em;margin:2em auto;padding:0 1em;color:#292338;line-height:1.7}h1,h2{line-height:1.25}p{white-space:pre-wrap}section{margin:2em 0}@media print{section{break-before:page}}</style></head><body><h1>'+srEscapeXml(s.title)+'</h1>'+s.chapters.map(c=>'<section><h2>'+srEscapeXml(c.title)+'</h2><p>'+srEscapeXml(c.text)+'</p></section>').join("\n")+'</body></html>\n';}
function srExportFilename(title,format){
  const base=String(title||"Story").replace(/[<>:"/\\|?*\u0000-\u001F]/g,"_").replace(/[. ]+$/g,"").slice(0,100).trim()||"Story";
  const safe=/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(base)?"_"+base:base;
  return safe+"."+format;
}
function srExportCrc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return(crc^0xffffffff)>>>0;}
function srConcat(parts){const size=parts.reduce((n,p)=>n+p.length,0);if(size>32*1024*1024)throw Error("Generated document exceeds the 32 MiB export limit.");const result=new Uint8Array(size);let pos=0;for(const p of parts){result.set(p,pos);pos+=p.length;}return result;}
function srZip(entries){
  // Store-only ZIP, UTF-8 names, deterministic DOS date. No external compressor required.
  const enc=new TextEncoder(),local=[],central=[];let offset=0;
  for(const [name,data] of entries){
    if(!/^[A-Za-z0-9_./\[\]-]+$/.test(name)||name.startsWith("/")||name.split("/").some(p=>p===".."||p==="."))throw Error("Invalid archive entry.");
    const n=enc.encode(name),b=typeof data==="string"?enc.encode(data):data,crc=srExportCrc32(b);
    const head=new Uint8Array(30+n.length),v=new DataView(head.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);head.set(n,30);
    const ch=new Uint8Array(46+n.length),cv=new DataView(ch.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,b.length,true);cv.setUint32(24,b.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);ch.set(n,46);
    local.push(head,b);central.push(ch);offset+=head.length+b.length;
  }
  const centralSize=central.reduce((n,p)=>n+p.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
  return srConcat([...local,...central,end]);
}
const SR_XML='<?xml version="1.0" encoding="UTF-8"?>';
function srDocx(s){
  const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const paragraph=(text,style)=>'<w:p>'+(style?'<w:pPr><w:pStyle w:val="'+style+'"/></w:pPr>':'')+'<w:r><w:t xml:space="preserve">'+srEscapeXml(text)+'</w:t></w:r></w:p>';
  const body=paragraph(s.title.replace(/\n/g," "),"Title")+s.chapters.map(c=>paragraph(c.title.replace(/\n/g," "),"Heading1")+c.text.split("\n").map(line=>paragraph(line)).join("")).join("");
  return srZip([
    ["[Content_Types].xml",SR_XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
    ["_rels/.rels",SR_XML+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/_rels/document.xml.rels",SR_XML+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ["word/styles.xml",SR_XML+'<w:styles xmlns:w="'+ns+'"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:sz w:val="24"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="48"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>'],
    ["word/document.xml",SR_XML+'<w:document xmlns:w="'+ns+'"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>']
  ]);
}
function srEpub(s,id,modified){
  const name=i=>"chapter-"+(i+1)+".xhtml",esc=srEscapeXml,head=(title)=>SR_XML+'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en"><head><title>'+esc(title)+'</title></head><body>';
  const manifest=s.chapters.map((c,i)=>'<item id="c'+(i+1)+'" href="'+name(i)+'" media-type="application/xhtml+xml"/>').join("");
  const spine=s.chapters.map((c,i)=>'<itemref idref="c'+(i+1)+'"/>').join("");
  const uid=esc("urn:uuid:"+id);
  return srZip([
    ["mimetype","application/epub+zip"],
    ["META-INF/container.xml",SR_XML+'<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ["EPUB/package.opf",SR_XML+'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">'+uid+'</dc:identifier><dc:title>'+esc(s.title)+'</dc:title><dc:language>en</dc:language><meta property="dcterms:modified">'+esc(modified)+'</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'+manifest+'</manifest><spine>'+spine+'</spine></package>'],
    ["EPUB/nav.xhtml",head("Contents")+'<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>'+s.chapters.map((c,i)=>'<li><a href="'+name(i)+'">'+esc(c.title)+'</a></li>').join("")+'</ol></nav></body></html>'],
    ...s.chapters.map((c,i)=>["EPUB/"+name(i),head(c.title)+'<h1>'+esc(c.title)+'</h1>'+c.text.split("\n\n").map(p=>'<p>'+esc(p).replace(/\n/g,'<br/>')+'</p>').join("")+'</body></html>'])
  ]);
}
function srWrapPdf(text,width,font,size){
  // Split into visual lines; split unusually long words at character boundaries.
  const lines=[];
  for(const original of text.replace(/\t/g,"    ").split("\n")){
    if(!original){lines.push("");continue;}
    let line="";
    for(const word of original.match(/\S+|\s+/g)||[]){
      if(font.widthOfTextAtSize(line+word,size)<=width){line+=word;continue;}
      if(line.trim()){lines.push(line.trimEnd());line="";}
      if(!word.trim())continue;
      for(const c of word){if(font.widthOfTextAtSize(line+c,size)>width&&line){lines.push(line);line="";}line+=c;}
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
async function srPdf(s,lib){
  if(!lib?.PDFDocument)throw Error("PDF export is not included in this build. Use EPUB, DOCX or TXT instead.");
  if(s.title.length+s.chapters.reduce((n,c)=>n+c.title.length+c.text.length,0)>300000)throw Error("PDF export currently supports up to 300,000 characters. Export EPUB or split your story.");
  const doc=await lib.PDFDocument.create();doc.setTitle(s.title);doc.setCreator("Story Radio");
  const regular=await doc.embedFont(lib.StandardFonts.Helvetica),bold=await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const all=[s.title,...s.chapters.flatMap(c=>[c.title,c.text])];
  for(const text of all){try{regular.encodeText(text.replace(/[\r\n\t]/g," "));}catch{throw Error("This PDF font cannot display some characters. Export EPUB, DOCX, HTML or TXT to preserve the original text.");}}
  let page,y,pages=0;const add=()=>{if(++pages>1000)throw Error("PDF exceeds the 1000-page export limit.");page=doc.addPage([595.28,841.89]);y=772;page.drawText(String(pages),{x:295,y:36,size:9,font:regular});};
  const draw=(text,font,size,leading)=>{for(const line of srWrapPdf(text,475,font,size)){if(y<65)add();if(line)page.drawText(line,{x:60,y,size,font});y-=leading;}};
  add();draw(s.title,bold,24,32);y-=20;
  for(const c of s.chapters){if(y<120)add();draw(c.title,bold,16,23);y-=8;draw(c.text,regular,11,16);y-=26;}
  return doc.save();
}
async function buildStoryExport(raw,format,options={}){
  if(!Object.hasOwn(SR_EXPORT_TYPES,format))throw Error("Choose a supported export format.");
  const s=srExportStory(raw),enc=new TextEncoder();let bytes;
  if(format==="txt")bytes=enc.encode([s.title,...s.chapters.map(c=>c.title+"\n\n"+c.text)].join("\n\n")+"\n");
  else if(format==="md")bytes=enc.encode(srMarkdown(s));
  else if(format==="html")bytes=enc.encode(srHtml(s));
  else if(format==="docx")bytes=srDocx(s);
  else if(format==="epub"){const id=options.id||globalThis.crypto.randomUUID(),modified=(options.modified||new Date().toISOString()).replace(/\.\d{3}Z$/,"Z");bytes=srEpub(s,id,modified);}
  else bytes=await srPdf(s,options.pdfLib||globalThis.PDFLib);
  return {bytes,mime:SR_EXPORT_TYPES[format],filename:srExportFilename(s.title,format)};
}
if(typeof module!=="undefined")module.exports={buildStoryExport,srExportStory,srEscapeXml,srZip,srWrapPdf};
