/* Local document import. No network calls or execution of imported content. */
const SR_IMPORT_MAX_BYTES=16*1024*1024;
const SR_IMPORT_MAX_TEXT=4*1024*1024;
const SR_IMPORT_MAX_ENTRIES=4096;
function storyTitle(filename){
  return String(filename).replace(/\.[^.]+$/,"").trim().slice(0,180)||"Imported story";
}
function normaliseStoryText(raw){
  const text=String(raw).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").trim();
  if(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(text))throw Error("Unsupported binary data in text.");
  if(text.length>SR_IMPORT_MAX_TEXT)throw Error("Extracted text is too large. Split the document into smaller files.");
  return text;
}
function splitStoryChapters(raw,markdown=false){
  const text=normaliseStoryText(raw);
  if(!text)throw Error("No readable text was found.");
  const chapters=[];let title="Chapter 1",lines=[];
  const push=()=>{const body=lines.join("\n").trim();if(body||title!=="Chapter 1")chapters.push({title,text:body});lines=[];};
  for(const line of text.split("\n")){
    const match=markdown?line.match(/^\s{0,3}#{1,2}\s+(.{1,160}?)\s*#*\s*$/u):line.match(/^\s*((?:chapter|part|book)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:[ \t]*[:.\-–—][^\n]{0,110})?)\s*$/iu);
    if(match&&chapters.length<999){push();title=match[1].trim();}else lines.push(line);
  }
  push();if(!chapters.length)chapters.push({title:"Chapter 1",text});
  return chapters;
}
function storyPlainText(title,chapters){
  return [String(title||"Untitled story"),...chapters.map(c=>String(c.title||"Untitled chapter")+"\n\n"+String(c.text??""))].join("\n\n")+"\n";
}
function safeStoryFilename(title){
  const s=String(title||"Story").replace(/[<>:"/\\|?*\u0000-\u001F]/g,"_").replace(/[. ]+$/g,"").slice(0,100).trim()||"Story";
  return (/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(s)?"_"+s:s)+".txt";
}
function checkedStoryText(bytes){
  try{return normaliseStoryText(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
  catch(e){if(e instanceof TypeError)throw Error("The file is not valid UTF-8 text.");throw e;}
}
function xmlDocument(text){
  if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error("Unsupported XML declarations.");
  const doc=new DOMParser().parseFromString(text,"application/xml");
  if(doc.getElementsByTagName("parsererror").length)throw Error("Invalid document XML.");
  return doc;
}
function htmlStoryText(markup){
  // A template is inert: scripts, external images and links are never mounted.
  const template=document.createElement("template");template.innerHTML=markup;
  template.content.querySelectorAll("script,style,template,noscript,iframe,object,embed,head,title,svg,math").forEach(n=>n.remove());
  const out=[];const block=new Set(["P","DIV","SECTION","ARTICLE","LI","BLOCKQUOTE","TR","H1","H2","H3","H4","H5","H6"]);
  function visit(node){
    if(node.nodeType===3){out.push(node.nodeValue);return;}
    if(node.nodeName==="BR"){out.push("\n");return;}
    if(block.has(node.nodeName))out.push("\n");
    for(const child of node.childNodes)visit(child);
    if(block.has(node.nodeName))out.push("\n");
  }
  visit(template.content);
  return normaliseStoryText(out.join("").replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n"));
}
function readZipDirectory(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),len=bytes.byteLength;
  const fail=()=>{throw Error("Invalid, protected or unsupported ZIP document.");};
  const u16=p=>{if(p<0||p+2>len)fail();return view.getUint16(p,true);},u32=p=>{if(p<0||p+4>len)fail();return view.getUint32(p,true);};
  let end=-1;for(let i=len-22;i>=Math.max(0,len-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===len){end=i;break;}
  if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail();
  const count=u16(end+10),size=u32(end+12),start=u32(end+16);
  if(count>SR_IMPORT_MAX_ENTRIES||start+size>end)fail();
  const entries=new Map();let at=start,total=0;
  for(let i=0;i<count;i++){
    if(at+46>start+size||u32(at)!==0x02014b50)fail();
    const flags=u16(at+8),method=u16(at+10),compressed=u32(at+20),expanded=u32(at+24),n=u16(at+28),extra=u16(at+30),comment=u16(at+32),offset=u32(at+42);
    if(at+46+n+extra+comment>start+size||flags&1||![0,8].includes(method)||u16(at+34)||expanded===0xffffffff||compressed===0xffffffff||offset===0xffffffff)fail();
    const name=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(at+46,at+46+n));
    if(!name||name.includes("\\")||name.startsWith("/")||name.split("/").some(x=>x===".."||x==="." )||entries.has(name))fail();
    total+=expanded;if(total>64*1024*1024)throw Error("Document expands beyond the safe memory limit.");
    if(offset+30>start||u32(offset)!==0x04034b50||u16(offset+8)!==method||(u16(offset+6)&1))fail();
    const localN=u16(offset+26),localExtra=u16(offset+28),data=offset+30+localN+localExtra;
    if(data+compressed>start||new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(offset+30,offset+30+localN))!==name)fail();
    entries.set(name,{method,compressed,expanded,data,crc:u32(at+16)});at+=46+n+extra+comment;
  }
  if(at!==start+size)fail();
  return entries;
}
function srCrc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
async function unzipStoryMember(bytes,entries,name,limit=SR_IMPORT_MAX_BYTES){
  const e=entries.get(name);if(!e)throw Error("A required document entry is missing: "+name);
  if(e.expanded>limit)throw Error("A document entry is too large.");
  const input=bytes.subarray(e.data,e.data+e.compressed);let output;
  if(e.method===0){output=input;if(input.length!==e.expanded)throw Error("Invalid stored document entry.");}
  else{
    if(typeof DecompressionStream!=="function")throw Error("Compressed documents need a newer browser or app WebView.");
    let reader;
    try{reader=new Blob([input]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();}
    catch{throw Error("Compressed documents need a newer browser or app WebView.");}
    const chunks=[];let length=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>limit||length>e.expanded)throw Error("Document entry exceeds its declared size.");chunks.push(value);}}
    catch(err){await reader.cancel().catch(()=>{});throw err;}
    finally{reader.releaseLock();}
    output=new Uint8Array(length);let pos=0;for(const chunk of chunks){output.set(chunk,pos);pos+=chunk.length;}
  }
  if(output.length!==e.expanded||srCrc32(output)!==e.crc)throw Error("Document archive is damaged.");
  return new TextDecoder("utf-8",{fatal:true}).decode(output);
}
function archivePath(base,href){
  if(!href||/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href))throw Error("External document resources are not imported.");
  const clean=decodeURIComponent(href.split("#")[0].split("?")[0]);if(clean.startsWith("/")||clean.includes("\\"))throw Error("Invalid archive resource path.");
  const parts=base.split("/").slice(0,-1);if(parts.length===1&&!parts[0])parts.pop();
  for(const p of clean.split("/")){if(!p||p===".")continue;if(p===".."){if(!parts.length)throw Error("Invalid archive path.");parts.pop();}else parts.push(p);}
  return parts.join("/");
}
async function importDocx(bytes){
  const entries=readZipDirectory(bytes);
  const doc=xmlDocument(await unzipStoryMember(bytes,entries,"word/document.xml"));
  const paragraphs=[];
  const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  for(const p of doc.getElementsByTagNameNS(ns,"p")){
    const parts=[];
    for(const node of p.getElementsByTagNameNS(ns,"*")){
      if(node.localName==="t")parts.push(node.textContent);
      else if(node.localName==="br"||node.localName==="cr")parts.push("\n");
      else if(node.localName==="tab")parts.push("\t");
    }
    const line=parts.join("");
    const style=p.getElementsByTagNameNS(ns,"pStyle")[0]?.getAttributeNS(ns,"val")||"";
    paragraphs.push(/^Heading[12]$/i.test(style)&&line.trim()?"## "+line:line);
  }
  return splitStoryChapters(paragraphs.join("\n\n"),true);
}
async function importEpub(bytes){
  const entries=readZipDirectory(bytes);
  if(entries.has("META-INF/encryption.xml"))throw Error("Protected or encrypted EPUB files are not supported.");
  const get=async name=>xmlDocument(await unzipStoryMember(bytes,entries,name));
  const container=await get("META-INF/container.xml");
  const packagePath=container.getElementsByTagNameNS("*","rootfile")[0]?.getAttribute("full-path");
  if(!packagePath||!entries.has(packagePath))throw Error("EPUB package not found.");
  const pkg=await get(packagePath);
  const title=pkg.getElementsByTagNameNS("*","title")[0]?.textContent.trim().slice(0,180);
  const items=new Map(Array.from(pkg.getElementsByTagNameNS("*","item"),e=>[e.getAttribute("id"),e.getAttribute("href")]));
  const chapters=[];let total=0;
  for(const ref of pkg.getElementsByTagNameNS("*","itemref")){
    if(ref.getAttribute("linear")==="no")continue;
    const href=items.get(ref.getAttribute("idref"));if(!href)throw Error("EPUB chapter is missing.");
    const markup=await unzipStoryMember(bytes,entries,archivePath(packagePath,href));
    const text=htmlStoryText(markup);if(!text)continue;
    total+=text.length;if(total>SR_IMPORT_MAX_TEXT||chapters.length>=1000)throw Error("EPUB exceeds the safe import limit.");
    chapters.push({title:"Chapter "+(chapters.length+1),text});
  }
  if(!chapters.length)throw Error("EPUB contains no readable chapters.");
  return {title,chapters};
}
async function importPdf(bytes){
  let pdfjs;
  try{pdfjs=await import("./pdfjs/pdf.mjs");}
  catch{throw Error("PDF support is missing from this build. Use a build that includes the local PDF reader.");}
  const base=new URL("./pdfjs/",document.baseURI);
  pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdf.worker.mjs",base).href;
  const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:false,disableFontFace:true,cMapUrl:new URL("cmaps/",base).href,cMapPacked:true,standardFontDataUrl:new URL("standard_fonts/",base).href,wasmUrl:new URL("wasm/",base).href});
  try{
    const pdf=await task.promise;
    if(pdf.numPages>500)throw Error("PDF exceeds 500 pages. Split it into smaller documents.");
    const permissions=await pdf.getPermissions();
    if(permissions&&pdfjs.PermissionFlag?.COPY!==undefined&&!permissions.includes(pdfjs.PermissionFlag.COPY))throw Error("This PDF does not permit text copying.");
    const chapters=[];let total=0,blank=0;
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      const data=await page.getTextContent();
      const text=normaliseStoryText(data.items.map(x=>typeof x.str==="string"?x.str+(x.hasEOL?"\n":" "):"").join(""));
      page.cleanup();if(!text){blank++;continue;}
      total+=text.length;if(total>SR_IMPORT_MAX_TEXT)throw Error("PDF text exceeds the safe import limit.");
      chapters.push({title:"Page "+i,text});
    }
    if(!chapters.length)throw Error("No readable text found. Scanned PDFs need OCR, which is not available yet.");
    return {chapters,warning:blank?blank+" page(s) contained no extractable text. Review your import; OCR is not available yet.":"PDF pages become chapters. Review text order, especially multi-column pages."};
  }catch(e){if(e?.name==="PasswordException")throw Error("Password-protected PDFs are not supported.");throw e;}
  finally{await task.destroy();}
}
async function parseStoryFile(filename,bytes){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>SR_IMPORT_MAX_BYTES)throw Error("Choose a non-empty file no larger than 16 MiB.");
  const ext=String(filename).split(".").pop().toLowerCase();let imported;
  if(ext==="txt"||ext==="md"||ext==="markdown")imported={chapters:splitStoryChapters(checkedStoryText(bytes),ext!=="txt")};
  else if(ext==="html"||ext==="htm")imported={chapters:splitStoryChapters(htmlStoryText(checkedStoryText(bytes)))};
  else if(ext==="docx")imported={chapters:await importDocx(bytes)};
  else if(ext==="epub")imported=await importEpub(bytes);
  else if(ext==="pdf")imported=await importPdf(bytes);
  else throw Error("Choose TXT, Markdown, HTML, DOCX, EPUB or PDF.");
  if(!imported.chapters?.length||!imported.chapters.some(c=>c.text.trim()))throw Error("No readable text found.");
  return {...imported,title:imported.title||storyTitle(filename)};
}
if(typeof module!=="undefined")module.exports={storyTitle,normaliseStoryText,splitStoryChapters,storyPlainText,safeStoryFilename,archivePath,srCrc32,readZipDirectory,unzipStoryMember,parseStoryFile};
