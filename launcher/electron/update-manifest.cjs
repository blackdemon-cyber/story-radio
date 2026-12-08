'use strict';
const crypto=require('node:crypto');
const fs=require('node:fs');
const REPO='blackdemon-cyber/story-radio';
const MANIFEST='story-radio-update-v1.txt', SIGNATURE='story-radio-update-v1.sig';
const NAMES=new Set(['Story-Radio-Windows-x64.exe','Story-Radio-Linux-x64.deb','Story-Radio-macOS-arm64.pkg','Story-Radio-macOS-x64.pkg','Story-Radio-macOS-arm64.dmg','Story-Radio-macOS-x64.dmg','Story-Radio-Android.apk','Story-Radio-Android-preview.apk']);
const MAX=16*1024,MAX_SIZE=2*1024*1024*1024;
function validVersion(v){return typeof v==='string'&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);}
function newer(v,current){if(!validVersion(v)||!validVersion(current))throw Error('Invalid update version.');const a=v.split('.').map(Number),b=current.split('.').map(Number);return (a.map((n,i)=>n-b[i]).find(Boolean)||0)>0;}
function verifyManifest(bytes,signature,publicKey,version,name){
 if(!validVersion(version)||!NAMES.has(name)||!Buffer.isBuffer(bytes)||!Buffer.isBuffer(signature)||!bytes.length||bytes.length>MAX||signature.length!==64)throw Error('Invalid signed update manifest.');
 const key=publicKey instanceof crypto.KeyObject&&publicKey.type==='public'?publicKey:crypto.createPublicKey(publicKey);
 if(key.asymmetricKeyType!=='ed25519'||!crypto.verify(null,bytes,key,signature))throw Error('Publisher signature verification failed.');
 if(bytes.some(b=>b!==9&&b!==10&&(b<32||b>126)))throw Error('Invalid manifest encoding.');
 const lines=bytes.toString('ascii').split('\n');
 if(lines.pop()!==''||lines.shift()!=='story-radio-update-v1\t'+REPO+'\t'+version||!lines.length||lines.length>NAMES.size)throw Error('Invalid manifest version or repository.');
 const entries=new Map();
 for(const line of lines){const parts=line.split('\t'),[asset,size,digest]=parts;
  if(parts.length!==3||!NAMES.has(asset)||entries.has(asset)||!/^[1-9]\d{0,9}$/.test(size)||Number(size)>MAX_SIZE||!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid signed installer entry.');
  entries.set(asset,{name:asset,size:Number(size),digest:'sha256:'+digest,version});
 }
 if(!entries.has(name))throw Error('No publisher-signed installer for this platform.');
 return Object.freeze(entries.get(name));
}
function assetUrl(version,name){if(!validVersion(version)||![...NAMES,MANIFEST,SIGNATURE].includes(name))throw Error('Invalid release asset.');return 'https://github.com/'+REPO+'/releases/download/v'+version+'/'+name;}
function allowedUrl(value){const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname);}
async function fetchTrusted(url,signal,fetcher=fetch){
 for(let i=0;i<6;i++){if(!allowedUrl(url))throw Error('Untrusted release host.');const r=await fetcher(url,{redirect:'manual',signal});if(r.status===200)return r;
  const location=r.headers.get('location');await r.body?.cancel();if(![301,302,303,307,308].includes(r.status)||!location)throw Error('Release request failed: '+r.status);url=new URL(location,url).href;
 }throw Error('Too many release redirects.');
}
async function readBounded(response,limit){const chunks=[];let size=0;try{for await(const chunk of response.body){size+=chunk.length;if(size>limit)throw Error('Release metadata exceeds size limit.');chunks.push(Buffer.from(chunk));}}catch(e){await response.body?.cancel().catch(()=>{});throw e;}return Buffer.concat(chunks,size);}
async function verifyFile(file,asset){const hash=crypto.createHash('sha256');let size=0;for await(const chunk of fs.createReadStream(file)){size+=chunk.length;if(size>asset.size)throw Error('Installer exceeds signed size.');hash.update(chunk);}if(size!==asset.size||'sha256:'+hash.digest('hex')!==asset.digest)throw Error('Installer does not match publisher-signed manifest.');}
module.exports={REPO,MANIFEST,SIGNATURE,MAX,verifyManifest,assetUrl,fetchTrusted,readBounded,verifyFile,newer,validVersion};
