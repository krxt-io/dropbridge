import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdtemp,open,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=new URL(process.argv[2]||'http://127.0.0.1:4173').origin;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,chromiumSandbox:true});
const fixture=await mkdtemp(join(tmpdir(),'password-direct-'));
async function digest(path){const hash=createHash('sha256');for await(const bytes of createReadStream(path))hash.update(bytes);return hash.digest('hex');}
try {
 const desktop=await browser.newContext({viewport:{width:1360,height:950}}),mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const a=await desktop.newPage(),b=await mobile.newPage(),c=await desktop.newPage();
 const errors=[],requests=[];
 for(const page of [a,b,c]){page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/api/'))requests.push({url:r.url(),method:r.method(),body:r.postData()||''});});page.setDefaultTimeout(45000);}
 await a.goto(origin);await a.locator('#portal-primary').click();await a.locator('#invite').click();assert.match(await a.locator('#status').innerText(),/Choose one/);
 await b.goto(origin+'/receive');await b.locator('#receive-password').fill('wrong-password-'+randomBytes(6).toString('hex'));await b.locator('#accept').click();await b.getByText(/No waiting sender found/).waitFor();
 const path=join(fixture,'résumé.bin'),handle=await open(path,'w');await handle.truncate(1_000_000_001);await handle.close();await a.locator('#source').setInputFiles(path);await a.locator('#invite').click();assert.match(await a.locator('#status').innerText(),/up to 1 GB/);
 const passwords=[];
 for(const size of [0,3145739,...(process.argv.includes('--large')?[1_000_000_000]:[])]){
  await a.goto(origin+'/direct');const source=await open(path,'w');await source.truncate(size);if(size)for(let offset=0;offset<size;offset+=1048576)await source.write(randomBytes(9),0,Math.min(9,size-offset),offset);await source.close();
  await a.locator('#source').setInputFiles(path);await a.locator('#send-password').fill('short');await a.locator('#invite').click();assert.match(await a.locator('#status').innerText(),/12 and 128/);
  await a.locator('#generate-password').click();const password=await a.locator('#send-password').inputValue();passwords.push(password);assert.ok(password.length>=12);
  await a.locator('#invite').click();await a.locator('#pairing').waitFor();assert.equal(await a.locator('#code').count(),0);assert.equal(await a.locator('#answer').count(),0);
  if(size===0){await c.goto(origin+'/direct');await c.locator('#source').setInputFiles(path);await c.locator('#send-password').fill(password);await c.locator('#invite').click();await c.getByText(/password is already in use/).waitFor();}
  await b.goto(origin+'/receive');await b.locator('#receive-password').fill(password);const start=Date.now();await b.locator('#accept').click();await b.locator('#download').waitFor({timeout:600000});await a.getByText('Delivered to the receiving device.',{exact:true}).waitFor();
  const pending=b.waitForEvent('download');await b.locator('#download').click();const download=await pending;assert.equal(download.suggestedFilename(),'résumé.bin');assert.equal(await digest(await download.path()),await digest(path));
  console.log(JSON.stringify({size,seconds:(Date.now()-start)/1000,checksum:'matched',pairing:'password only'}));
  const roomId=await a.evaluate(async password=>(await import('/connect-key.js')).connectionId(password),password);
  await a.waitForFunction(async id=>(await fetch('/api/connect?id='+id)).status===404,roomId);
 }
 // Cancellation clears the temporary connection and leaves no downloadable partial file.
 await a.goto(origin+'/direct');await a.locator('#source').setInputFiles(path);await a.locator('#generate-password').click();const cancelled=await a.locator('#send-password').inputValue();await a.locator('#invite').click();await a.locator('#pairing').waitFor();await a.locator('#reset').click();await a.locator('#browse').waitFor();
 await b.goto(origin+'/receive');await b.locator('#receive-password').fill(cancelled);await b.locator('#accept').click();await b.getByText(/No waiting sender found/).waitFor();
 const interrupted=await open(path,'w');await interrupted.truncate(80_000_000);await interrupted.close();await a.locator('#source').setInputFiles(path);await a.locator('#generate-password').click();const pass=await a.locator('#send-password').inputValue();await a.locator('#invite').click();await a.locator('#pairing').waitFor();await b.locator('#receive-password').fill(pass);await b.locator('#accept').click();await b.waitForFunction(()=>document.querySelector('#progress').value>0);await a.locator('#reset').click();await b.getByText(/Connection lost or blocked/).waitFor();assert.equal(await b.locator('#download').isVisible(),false);
 const unsupported=await desktop.newPage();await unsupported.addInitScript(()=>{window.RTCPeerConnection=undefined;});await unsupported.goto(origin+'/direct');await unsupported.getByText(/does not support direct connections/).waitFor();assert.ok(await unsupported.locator('#invite').isDisabled());await unsupported.close();
 const shots=process.env.SCREENSHOT_DIR;if(shots)await mkdir(shots,{recursive:true});
 for(const width of [360,390,768,1360]){await a.setViewportSize({width,height:950});for(const route of ['/direct','/receive']){await a.goto(origin+route);assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(shots)await a.screenshot({path:`${shots}/${width}-${route.slice(1)}.png`,fullPage:true,animations:'disabled'});}}
 for(const request of requests){assert.ok(request.url.includes('/api/connect'));assert.ok(request.body.length<16000);for(const password of passwords)assert.ok(!request.body.includes(password)&&!request.url.includes(password));assert.ok(!request.body.includes('résumé.bin'));}
 assert.deepEqual(errors,[]);console.log('PASS: password-only pairing, wrong/short/duplicate passwords, exact downloads, cancellation/cleanup, interruption, unsupported browser, 8 layouts; no file uploads or plaintext passwords.');
}finally{await browser.close();await rm(fixture,{recursive:true,force:true});}
