// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {collectPiperEspeakSource,verifyArchivedPiperEspeakSource,verifyPiperEspeakSource} from './piper-espeak-source.mjs';

const commit='0f65aa301e0d6bae5e172cc74197d32a6182200f';
const member='runtime-dependency-sources/espeak-ng-'+commit+'.zip';
const filename=(build,arch)=>path.join(build,`obj-piper-phonemize-${arch}`,'e','src',commit+'.zip');
async function fixture(fn){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'nexus-espeak-source-'));
  try {await fn(root);}
  finally {await fs.rm(root,{recursive:true,force:true});}
}

test('corresponding source collection rejects missing, unchecked and wrong architecture inputs',()=>fixture(async root=>{
  const build=path.join(root,'build'), work=path.join(root,'work');
  await assert.rejects(collectPiperEspeakSource(build,work,'i386'),/architecture/);
  await assert.rejects(collectPiperEspeakSource(build,work,'x86_64'),{code:'ENOENT'});
  const downloaded=filename(build,'x86_64');
  await fs.mkdir(path.dirname(downloaded),{recursive:true});
  await fs.writeFile(downloaded,'not a locked source archive');
  await assert.rejects(collectPiperEspeakSource(build,work,'x86_64'),/Invalid eSpeak NG/);
  await assert.rejects(verifyPiperEspeakSource(work),{code:'ENOENT'});
  assert.throws(()=>verifyArchivedPiperEspeakSource('unused',[]),/Missing or duplicated/);
  assert.throws(()=>verifyArchivedPiperEspeakSource('unused',[member,member]),/Missing or duplicated/);
}));

// A developer may provide the exact upstream archive without any test downloads.
const pinned=process.env.NEXUS_TEST_ESPEAK_ARCHIVE;
test('actual pinned build source survives collection and source archive verification',{skip:!pinned},()=>fixture(async root=>{
  const build=path.join(root,'build'), work=path.join(root,'work');
  const downloaded=filename(build,'aarch64');
  await fs.mkdir(path.dirname(downloaded),{recursive:true});
  await fs.mkdir(path.dirname(path.join(work,member)),{recursive:true});
  await fs.copyFile(pinned,downloaded);
  const notices=await collectPiperEspeakSource(build,work,'aarch64');
  assert.equal(notices.length,4);
  assert.deepEqual(notices.map(({name})=>name),['eSpeak-NG-COPYING','eSpeak-NG-COPYING.APACHE','eSpeak-NG-COPYING.BSD2','eSpeak-NG-COPYING.UCD']);
  await verifyPiperEspeakSource(work);
  const artifact=path.join(root,'candidate-source.tar.xz');
  execFileSync('tar',['-cJf',artifact,'-C',work,member]);
  verifyArchivedPiperEspeakSource(artifact,[member]);
  await fs.writeFile(path.join(work,member),'changed');
  await assert.rejects(verifyPiperEspeakSource(work),/Invalid eSpeak NG/);
}));
