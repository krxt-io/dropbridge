import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin=process.argv[2] || 'http://127.0.0.1:4173';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,chromiumSandbox:true});
const cleanup=[];
try {
 const sender=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
 const receiver=await browser.newContext({permissions:['clipboard-read','clipboard-write'],viewport:{width:390,height:844}});
 const a=await sender.newPage(),b=await receiver.newPage();const errors=[],downloads=[];
 for(const page of [a,b]){page.on('pageerror',e=>errors.push(e.message));page.on('download',()=>downloads.push('download'));}
 const note='A shared pad 🌍\n  indented\n<script>window.injected = true</script>',password='test-only-secret-passphrase';
 async function unlock(page,link,pw=password){await page.goto(link);await page.locator('#note-password').fill(pw);await page.locator('#note-unlock').click();await page.locator('#note-text').waitFor();}
 await a.goto(origin+'/clipboard');await a.locator('#clip-content').fill(note);await a.locator('#clip-password').fill(password);await a.locator('#clip-submit').click();
 await a.locator('#note-link').waitFor();const link=await a.locator('#note-link').inputValue();
 assert.match(link,/#pad=[A-Za-z0-9_-]{24}$/);assert.ok(!link.includes(password));
 const id=new URL(link).hash.slice(5);
 const token=await a.evaluate(async({id,password})=>{const packet=await (await fetch('/api/pads?id='+id)).json();return (await import('/password-note.js')).padWriteToken(packet.ciphertext,password);},{id,password});
 cleanup.push({id,token});
 assert.equal(await a.locator('#clip-password').inputValue(),'');
 await a.bringToFront();await a.locator('#note-copy-link').click();await a.getByText('Pad link copied. Send the password separately.',{exact:true}).waitFor();assert.equal(await a.evaluate(()=>navigator.clipboard.readText()),link);
 await b.goto(link);await b.locator('#note-password').fill('wrong-long-password');await b.locator('#note-unlock').click();await b.getByText(/Wrong password/).waitFor();assert.ok(await b.locator('#note-text').isHidden());
 await b.locator('#note-password').fill(password);await b.locator('#note-unlock').click();await b.locator('#note-text').waitFor();assert.equal(await b.locator('#note-text').inputValue(),note);assert.equal(await b.evaluate(()=>window.injected),undefined);
 await unlock(a,link);await b.locator('#note-text').fill('Version two 🌍');await b.locator('#pad-save').click();await b.getByText(/Changes saved/).waitFor();
 await a.locator('#note-text').fill('My competing draft');await a.locator('#pad-save').click();await a.getByText(/Someone saved a newer version/).waitFor();assert.equal(await a.locator('#note-text').inputValue(),'My competing draft');
 a.once('dialog',dialog=>dialog.accept());await a.locator('#pad-refresh').click();await a.getByText('Latest saved version loaded.',{exact:true}).waitFor();assert.equal(await a.locator('#note-text').inputValue(),'Version two 🌍');
 await a.locator('#note-text').fill('Saved from the first device');await a.locator('#pad-save').click();await a.getByText(/Changes saved/).waitFor();
 await b.locator('#pad-refresh').click();await b.getByText('Latest saved version loaded.',{exact:true}).waitFor();assert.equal(await b.locator('#note-text').inputValue(),'Saved from the first device');
 await b.bringToFront();await b.locator('#note-copy-text').click();await b.getByText('Text copied.',{exact:true}).waitFor();assert.equal(await b.evaluate(()=>navigator.clipboard.readText()),'Saved from the first device');
 assert.equal(await b.evaluate(()=>localStorage.length+sessionStorage.length),0);
 const shots=process.env.SCREENSHOT_DIR;if(shots)await mkdir(shots,{recursive:true});
 for(const width of [360,390,768,1360]){await b.setViewportSize({width,height:900});await b.evaluate(()=>scrollTo(0,0));assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(shots)await b.screenshot({path:`${shots}/${width}-read.png`,fullPage:true,animations:'disabled'});}
 await b.locator('#note-lock').click();assert.equal(await b.locator('#note-text').inputValue(),'');await b.reload();await b.locator('#note-password').waitFor();assert.ok(await b.locator('#note-reader').isHidden());
 if(shots)await b.screenshot({path:`${shots}/locked.png`,fullPage:true,animations:'disabled'});
 const third=await browser.newContext();const c=await third.newPage();await unlock(c,link);assert.equal(await c.locator('#note-text').inputValue(),'Saved from the first device');
 await c.locator('#note-text').fill('');await c.locator('#pad-save').click();await c.getByText(/Changes saved/).waitFor();await c.locator('#note-lock').click();await c.locator('#note-password').fill(password);await c.locator('#note-unlock').click();await c.locator('#note-text').waitFor();assert.equal(await c.locator('#note-text').inputValue(),'');
 c.once('dialog',dialog=>dialog.accept());await c.locator('#pad-delete').click();await c.getByText('Pad deleted.',{exact:true}).waitFor();
 await b.locator('#note-password').fill(password);await b.locator('#note-unlock').click();await b.getByText(/expired or was deleted/).waitFor();
 cleanup.length=0;await third.close();
 await a.goto(origin+'/clipboard');if(shots)await a.screenshot({path:`${shots}/compose.png`,fullPage:true,animations:'disabled'});
 assert.deepEqual(errors,[]);assert.deepEqual(downloads,[]);
 console.log('PASS: shared pad create/unlock/edit/save, cross-browser persistence, conflict protection, latest version, copy, lock/reload, empty pad, expiry/deletion handling, 4 layouts, no downloads or browser storage.');
}finally{
 for(const {id,token} of cleanup)try{const current=await (await fetch(origin+'/api/pads?id='+id)).json();await fetch(origin+'/api/pads?id='+id,{method:'DELETE',headers:{Authorization:'Bearer '+token,'If-Match':current.etag}});}catch{}
 await browser.close();
}
