import {test} from 'node:test';
import assert from 'node:assert/strict';
import {memoryPads,padService} from '../../server/pads.mjs';
import {protectNote,unlockNote,padWriteToken} from '../../public/password-note.js';
const password='a-long-test-passphrase';
test('shared pads persist encrypted revisions, require auth, reject stale saves and delete',async()=>{
 const store=memoryPads(),service=padService(store);
 const call=(method,id,body,token,etag,origin)=>service(new Request('https://pad.test/api/pads'+(id?'?id='+id:''),{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(etag?{'If-Match':etag}:{}),...(origin?{Origin:origin}:{})},body:body?JSON.stringify(body):undefined}));
 const ciphertext=await protectNote('first',password),token=await padWriteToken(ciphertext,password);
 const created=await call('POST',null,{ciphertext},token);assert.equal(created.status,201);const initial=await created.json();
 const read=await (await call('GET',initial.id)).json();assert.equal(await unlockNote(read.ciphertext,password),'first');assert.equal(read.authHash,undefined);
 assert.ok(!(await store.get(initial.id)).doc.ciphertext.includes('first'));
 const next=await protectNote('second',password,ciphertext);
 assert.equal(await padWriteToken(next,password),token);
 assert.equal((await call('PUT',initial.id,{ciphertext:next},'x'.repeat(43),read.etag)).status,403);
 assert.equal((await call('PUT',initial.id,{ciphertext:next},token,read.etag,'https://other.test')).status,403);
 const saved=await call('PUT',initial.id,{ciphertext:next},token,read.etag);assert.equal(saved.status,200);const version=await saved.json();
 assert.equal((await call('PUT',initial.id,{ciphertext},token,read.etag)).status,409);
 assert.equal(await unlockNote((await (await call('GET',initial.id)).json()).ciphertext,password),'second');
 const empty=await protectNote('',password,next);assert.equal(await unlockNote(empty,password),'');
 assert.equal((await call('PUT',initial.id,{ciphertext:await protectNote('changed salt',password)},token,version.etag)).status,400);
 assert.equal((await call('DELETE',initial.id,null,token,read.etag)).status,409);
 assert.equal((await call('DELETE',initial.id,null,token,version.etag)).status,204);
 assert.equal((await call('GET',initial.id)).status,404);
});
test('concurrent writers cannot both replace the same revision',async()=>{
 const store=memoryPads();const etag=await store.put('pad',{text:1});
 const results=await Promise.allSettled([store.put('pad',{text:2},etag),store.put('pad',{text:3},etag)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('pad expiry, oversized input, malformed data and storage failure',async()=>{
 const ciphertext=await protectNote('expiry',password),token=await padWriteToken(ciphertext,password);
 const store=memoryPads(),service=padService(store),id='a'.repeat(24);
 await store.put(id,{ciphertext,expiresAt:Date.now()-1});assert.equal((await service(new Request('https://pad.test/api/pads?id='+id))).status,404);
 for(const [data,status] of [[{ciphertext:'x'.repeat(34000)},413],[{ciphertext:'invalid'},400]]) {
  assert.equal((await service(new Request('https://pad.test/api/pads',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)}))).status,status);
 }
 assert.equal((await padService({get(){throw Error('offline')}})(new Request('https://pad.test/api/pads?id='+id))).status,503);
});
