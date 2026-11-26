import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from '../../worker/index.js';
import handler from '../../api/relay.js';
import { clipContent, wifiContent, bytesOf } from '../../public/toolkit.js';
const app = makeApp({'/index.html':{bytes:'home',type:'text/html'},'/direct.html':{bytes:'direct',type:'text/html'}});
test('cloud endpoints reject every storage operation without bindings',async()=>{
  for(const method of ['GET','POST','PUT','DELETE']) for(const path of ['/api/transfers','/api/transfers/old/chunk/0/0','/api/relay']) {
    const response=await app.fetch(new Request('https://test.example'+path,{method}));
    assert.equal(response.status,410); assert.match(await response.text(),/removed/);
  }
});
test('Vercel relay is retired',()=>{
  let code,body; handler({}, {status(n){code=n;return this},json(data){body=data}});
  assert.equal(code,410); assert.match(body.error,/removed/);
});
test('all routes and the old send alias work without storage',async()=>{
  for(const path of ['/','/qr','/receive','/activity','/guide','/clipboard','/direct','/direct/','/send']) {
    const response=await app.fetch(new Request('https://test.example'+path)); assert.equal(response.status,200);
    assert.equal(await response.text(), /direct|send|receive/.test(path)?'direct':'home');
  }
  assert.equal((await app.fetch(new Request('https://test.example/missing'))).status,404);
  assert.equal((await app.fetch(new Request('https://test.example/direct',{method:'POST'}))).status,405);
  assert.equal(await (await app.fetch(new Request('https://test.example/direct',{method:'HEAD'}))).text(),'');
});
test('clipboard validates content and counts Unicode bytes',()=>{
  assert.equal(clipContent('text','Hello 🌍'),'Hello 🌍'); assert.equal(bytesOf('🌍'),4);
  assert.throws(()=>clipContent('text','🌍'.repeat(6001)),/24 KB/);
  assert.throws(()=>clipContent('link','javascript:alert(1)'),/HTTP/);
  assert.throws(()=>clipContent('text','   '));
});
test('Wi-Fi QR escapes reserved characters and omits open passwords',()=>{
  assert.equal(wifiContent({ssid:'a;b',security:'nopass',password:'private',hidden:true}),'WIFI:T:nopass;S:a\\;b;H:true;;');
  assert.throws(()=>wifiContent({ssid:'test',security:'WPA',password:''}),/password/);
});
