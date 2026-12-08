const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {verifyManifest,verifyFile,newer,assetUrl,fetchTrusted,readBounded}=require('../launcher/electron/update-manifest.cjs');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519'); // disposable test key only
const name='Story-Radio-Linux-x64.deb',version='1.12.0',content=Buffer.from('test installer'),digest=crypto.createHash('sha256').update(content).digest('hex');
const head='story-radio-update-v1\tblackdemon-cyber/story-radio\t'+version+'\n',entry=name+'\t'+content.length+'\t'+digest+'\n';
const signed=s=>{const bytes=Buffer.from(s);return [bytes,crypto.sign(null,bytes,privateKey),publicKey,version,name];};
test('valid publisher signature binds release, platform, size and digest',()=>assert.deepEqual(verifyManifest(...signed(head+entry)),{name,version,size:content.length,digest:'sha256:'+digest}));
test('wrong key, tampering, unsigned, cross-version and missing assets rejected',()=>{
 const a=signed(head+entry),wrong=crypto.generateKeyPairSync('ed25519').publicKey;
 assert.throws(()=>verifyManifest(a[0],a[1],wrong,version,name));
 assert.throws(()=>verifyManifest(Buffer.from(head+entry.replace(digest,'0'.repeat(64))),...a.slice(1)));
 assert.throws(()=>verifyManifest(a[0],Buffer.alloc(0),...a.slice(2)));
 assert.throws(()=>verifyManifest(...a.slice(0,3),'1.13.0',name));
 assert.throws(()=>verifyManifest(...a.slice(0,4),'Story-Radio-Windows-x64.exe'));
});
test('even signed malformed manifests are rejected',()=>{for(const s of [head+entry+entry,head+entry.replace(name,'../evil.exe'),head+entry.replace('\t14\t','\t9999999999\t'),head+entry.trimEnd(),head+entry.replace('\n','\r\n'),head.replace('blackdemon-cyber','other')+entry])assert.throws(()=>verifyManifest(...signed(s)),s);});
test('downgrade and version/URL injection rejected',()=>{assert.equal(newer('1.12.0','1.11.0'),true);assert.equal(newer('1.10.0','1.11.0'),false);assert.equal(newer('1.11.0','1.11.0'),false);assert.throws(()=>assetUrl('../1.12.0',name));assert.throws(()=>assetUrl(version,'../file'));});
test('redirect to unrelated host blocked before request, allowed host accepted',async()=>{
 let calls=0;await assert.rejects(fetchTrusted(assetUrl(version,name),undefined,async()=>{calls++;return new Response(null,{status:302,headers:{location:'https://evil.invalid/file'}})}),/Untrusted/);assert.equal(calls,1);
 const good=await fetchTrusted(assetUrl(version,name),undefined,async url=>url.includes('github.com/')?new Response(null,{status:302,headers:{location:'https://release-assets.githubusercontent.com/test'}}):new Response('ok'));assert.equal(await good.text(),'ok');
 await assert.rejects(readBounded(new Response('12345'),4),/size limit/);
});
test('downloaded file verified against signed bytes; wrong size or contents rejected',async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sr-update-'));try{const file=path.join(dir,name),asset=verifyManifest(...signed(head+entry));await fs.writeFile(file,content);await verifyFile(file,asset);await fs.writeFile(file,Buffer.alloc(content.length));await assert.rejects(verifyFile(file,asset));await fs.writeFile(file,Buffer.alloc(content.length+1));await assert.rejects(verifyFile(file,asset));}finally{await fs.rm(dir,{recursive:true,force:true});}});
