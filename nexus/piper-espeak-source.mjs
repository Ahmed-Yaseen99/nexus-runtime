// SPDX-License-Identifier: MIT
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {sha256,sourceEnvironment} from './inputs.mjs';

// piper-phonemize 5ecbb9b builds this exact eSpeak NG commit as an
// ExternalProject. Retain the source actually consumed by that build.
const commit='0f65aa301e0d6bae5e172cc74197d32a6182200f';
const bytes=18003706;
const digest='150fc955926a084a77ebe25c9e8287bde2e2a17bbf9b23a25c147b556837949f';
const name='espeak-ng-'+commit+'.zip';
const member='runtime-dependency-sources/'+name;
const licenses={
  COPYING:'8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903',
  'COPYING.APACHE':'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
  'COPYING.BSD2':'a8b0c1c7d7af6c0415c068be8cf373799d1a42b0707b79dc4ccfcaf593cd902d',
  'COPYING.UCD':'be029c50df83105a810e391778b6edcb522d6cb4b4e142332aca54437a499bf7',
};

function verifyBytes(data){
  if(data.length!==bytes||sha256(data)!==digest)throw Error('eSpeak NG source archive differs from the checked pin');
  return data;
}

async function readArchive(file){
  const handle=await fs.open(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try {
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size!==bytes)throw Error('Invalid eSpeak NG corresponding source archive');
    const data=Buffer.alloc(bytes+1);
    let offset=0;
    while(offset<data.length){
      const {bytesRead}=await handle.read(data,offset,data.length-offset,offset);
      if(!bytesRead)break;
      offset+=bytesRead;
    }
    return verifyBytes(data.subarray(0,offset));
  } finally {await handle.close();}
}

export async function collectPiperEspeakSource(build,work,arch){
  if(!['x86_64','aarch64'].includes(arch))throw Error('Invalid Piper build architecture');
  const archive=await readArchive(path.join(build,`obj-piper-phonemize-${arch}`,'e','src',commit+'.zip'));
  const existing=path.join(work,member);
  try {await fs.writeFile(existing,archive,{flag:'wx'});}
  catch(error){if(error.code!=='EEXIST')throw error;await readArchive(existing);}
  return Object.entries(licenses).map(([file,expected])=>{
    const data=execFileSync('python3',['-c','import io,sys,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())).read(sys.argv[1]))',`espeak-ng-${commit}/${file}`],{input:archive,maxBuffer:64*1024,timeout:15000});
    if(sha256(data)!==expected)throw Error('eSpeak NG license changed: '+file);
    return {name:'eSpeak-NG-'+file,bytes:data};
  });
}

export async function verifyPiperEspeakSource(work){
  await readArchive(path.join(work,member));
}

export function verifyArchivedPiperEspeakSource(archive,listing){
  if(listing.filter(file=>file===member).length!==1)throw Error('Missing or duplicated eSpeak NG archive member');
  const data=execFileSync('tar',['-xOJf',archive,'--',member],{env:sourceEnvironment(),maxBuffer:bytes+4096,timeout:120000});
  verifyBytes(data);
}
