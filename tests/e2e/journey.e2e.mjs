import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = new URL(process.argv[2] || "http://127.0.0.1:4173").origin;
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,chromiumSandbox:true});
const errors=[],apiCalls=[];
try {
  const context=await browser.newContext({viewport:{width:1360,height:900},permissions:['clipboard-read','clipboard-write']});
  const a=await context.newPage(), b=await context.newPage();
  for(const page of [a,b]) {
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.url().includes('/api/')&&!r.url().includes('/api/pads')&&!r.url().includes('/api/connect'))apiCalls.push(r.url());});
  }
  await a.goto(origin);
  await a.locator('#journey-play').click();
  await a.waitForFunction(()=>Number(document.querySelector('#journey-position').value)>4);
  await a.locator('#journey-play').click();
  const paused=await a.locator('#journey-position').inputValue();
  await a.waitForTimeout(150);assert.equal(await a.locator('#journey-position').inputValue(),paused);
  await a.locator('#journey-position').press('End');
  assert.equal(await a.locator('#journey-caption').innerText(),'Ready to download');
  for(const mode of ['clipboard','qr','files']) {
    await a.locator(`.portal-mode[data-mode=${mode}]`).click();
    assert.equal(await a.locator(`.portal-mode[data-mode=${mode}]`).getAttribute('aria-pressed'),'true');
    assert.equal(await a.locator('#journey-position').inputValue(),'0');
  }
  await a.locator('.portal-mode[data-mode=files]').press('ArrowRight');
  assert.equal(await a.locator('.portal-mode[data-mode=clipboard]').getAttribute('aria-pressed'),'true');
  await a.locator('.turn-card').click();assert.ok(await a.locator('#postcard-back').isVisible());
  await a.locator('.turn-card').click();assert.ok(await a.locator('#journey-position').isVisible());
  await a.goto(origin+'/qr');
  assert.ok(await a.locator('#qr-save').isDisabled());
  await a.bringToFront(); await a.evaluate(()=>navigator.clipboard.writeText('Hello 🌍'));
  await a.locator('#qr-paste').click();await a.waitForFunction(()=>document.querySelector('#qr-content').value === 'Hello 🌍');assert.equal(await a.locator('#qr-content').inputValue(),'Hello 🌍');
  for(const palette of ['ink','peach','lime','blue']) {
    await a.locator('#qr-palette').selectOption(palette);
    await a.locator('#qr-form button[type=submit]').click();await a.locator('#qr-preview canvas').waitFor();
  }
  const png=a.waitForEvent('download');await a.locator('#qr-save').click();
  assert.equal((await readFile(await (await png).path())).subarray(1,4).toString(),'PNG');
  await a.locator('#qr-content').fill('changed');assert.ok(await a.locator('#qr-save').isDisabled());
  await a.locator('#qr-content').fill('🌍'.repeat(129));await a.locator('#qr-form button[type=submit]').click();
  assert.match(await a.locator('#qr-notice').innerText(),/512/);
  await a.locator('#qr-mode').selectOption('wifi');await a.locator('#wifi-name').fill('Guest; WiFi');
  await a.locator('#wifi-password').fill('private-password');await a.locator('#wifi-hidden').check();
  await a.locator('#qr-form button[type=submit]').click();await a.locator('#qr-preview canvas').waitFor();
  await a.locator('#wifi-security').selectOption('nopass');assert.ok(await a.locator('#wifi-password').isDisabled());
  await a.locator('#qr-form button[type=submit]').click();await a.locator('#qr-preview canvas').waitFor();
  await a.locator('#qr-reset').click();assert.ok(await a.locator('#qr-save').isDisabled());
  assert.equal(await a.locator('#qr-mode').inputValue(),'text');
  await a.goto(origin+'/clipboard');
  await a.locator('#clip-password').fill('a-long-test-password');await a.locator('#clip-kind').selectOption('link');await a.locator('#clip-content').fill('javascript:alert(1)');
  await a.locator('#clip-submit').click();assert.match(await a.locator('#clipboard-notice').innerText(),/HTTP/);
  await a.locator('#clip-kind').selectOption('code');await a.locator('#clip-content').fill('sample');
  await a.locator('#clip-clear').click();assert.equal(await a.locator('#clip-content').inputValue(),'');
  const note='const note = "Hello 🌍";';
  await a.bringToFront();await a.evaluate(text=>navigator.clipboard.writeText(text),note);await a.locator('#clip-paste').click();await a.waitForFunction(text=>document.querySelector('#clip-content').value===text,note);
  await a.locator('#clip-password').fill('a-long-test-password');
  await a.locator('#clip-submit').click();await a.locator('#note-link').waitFor();
  await b.goto(await a.locator('#note-link').inputValue());await b.locator('#note-password').fill('a-long-test-password');
  await b.locator('#note-unlock').click();await b.locator('#note-text').waitFor();
  assert.equal(await b.locator('#note-text').inputValue(),note);b.once('dialog',dialog=>dialog.accept());await b.locator('#pad-delete').click();await b.getByText('Pad deleted.',{exact:true}).waitFor();
  await a.goto(origin+'/direct');await a.locator('#source').setInputFiles({name:'journey.txt',mimeType:'text/plain',buffer:Buffer.from(note)});
  await a.locator('#generate-password').click();const transferPassword=await a.locator('#send-password').inputValue();
  await a.locator('#invite').click();await a.locator('#pairing').waitFor();
  await b.goto(origin+'/receive');await b.locator('#receive-password').fill(transferPassword);await b.locator('#accept').click();
  await b.locator('#download').waitFor();const received=b.waitForEvent('download');await b.locator('#download').click();
  assert.equal(await readFile(await (await received).path(),'utf8'),note);
  await a.goto(origin+'/activity');assert.match(await a.locator('#activity').innerText(),/journey.txt/);
  await a.locator('#activity-filter').selectOption('send');assert.match(await a.locator('#activity').innerText(),/Sent/);
  await a.locator('#activity-search').fill('not-found');assert.match(await a.locator('#activity').innerText(),/No matching/);
  await a.goto(origin+'/guide');
  for(const detail of await a.locator('details').all()) {
    if(!await detail.getAttribute('open')) {if(!await detail.evaluate(el=>el.open))await detail.locator('summary').click();}
    assert.ok(await detail.locator('p').isVisible());
  }
  await a.goto(origin+'/send');assert.ok(await a.locator('#source').isVisible());
  const shots=process.env.SCREENSHOT_DIR;if(shots)await mkdir(shots,{recursive:true});
  for(const width of [360,390,768,1360]) {
    await a.setViewportSize({width,height:900});
    for(const route of ['/','/direct','/clipboard','/receive','/qr','/activity','/guide']) {
      await a.goto(origin+route);
      assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${route} overflows ${width}`);
      assert.equal(await a.getByText('Cloud Send',{exact:true}).count(),0);
      assert.equal(await a.locator('nav a[aria-current=page]').count(),route==='/'?0:1);
      const duplicate=await a.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(el=>el.id);return ids.length!==new Set(ids).size});
      assert.equal(duplicate,false);
      if(shots && [390,1360].includes(width))await a.screenshot({path:`${shots}/${width}-${route.slice(1)||'home'}.png`,fullPage:true});
    }
  }
  await context.setOffline(true);await a.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Offline'));
  await context.setOffline(false);
  assert.deepEqual(errors,[]);assert.deepEqual(apiCalls,[]);
  console.log('UI PASS: home animation, keyboard modes, postcard, QR palettes/PNG/Wi-Fi/reset/validation, shared pad unlock, receive validation, activity filters, guide, old send alias, 28 responsive route checks, zero file relay API calls and page errors.');
} finally {await browser.close();}
