import {protectNote,unlockNote,padWriteToken} from './password-note.js';
import {connectionId,randomSecret,transferPassword} from './connect-key.js';
const MAX = 1_000_000_000;

const el = id => document.getElementById(id);
const receiving = location.pathname.replace(/\/$/,'') === '/receive';
let room=null, disposed=false;
const wifiHelp = 'Connection lost or blocked. Connect both devices to the same Wi-Fi, then start again with a new transfer password.';
const batchSize = 1024 * 1024;
let peer, channel, file, metadata, downloadUrl, timer;
let received = 0, batchBytes = 0, batch = [], parts = [];
let started = 0, lastPaint = 0, finished = false, failed = false;

function stage(state, title) {
  document.querySelector('.direct-workspace').dataset.state = state;
  el('stage-title').textContent = title;
  const active = ['complete','error'].includes(state) ? 'deliver' : state;
  document.querySelectorAll('[data-step]').forEach(item => {
    if(item.dataset.step === active) item.setAttribute('aria-current','step'); else item.removeAttribute('aria-current');
  });
}
function selection() {
  const selected = el('source').files[0];
  el('file-selection').hidden = !selected;
  el('browse').lastChild.textContent = selected ? 'Choose another file' : 'Choose a file';
  if(selected) {
    el('file-name').textContent = selected.name;
    el('file-size').textContent = selected.size < 1000000 ? (selected.size/1000).toFixed(1)+' KB' : (selected.size/1000000).toFixed(1)+' MB';
    status(selected.size > MAX ? 'Choose one file up to 1 GB.' : 'Ready. Choose a password to connect your devices.');
  } else status('Choose a file to get started.');
}
el('browse').onclick = () => el('source').click();
el('source').onchange = selection;
el('remove-file').onclick = () => {el('source').value = '';selection();el('browse').focus();};
const drop = el('file-drop');
drop.ondragover = event => {event.preventDefault();drop.classList.add('drag');};
drop.ondragleave = event => {if(!drop.contains(event.relatedTarget))drop.classList.remove('drag');};
drop.ondrop = event => {
  event.preventDefault();drop.classList.remove('drag');
  if(event.dataTransfer.files.length !== 1) return status('Choose one file at a time. Create a ZIP first to send several files.');
  el('source').files = event.dataTransfer.files;selection();
};
function status(text) { el('status').textContent = text; }
function fail(message = wifiHelp) {
  if (finished || failed) return;
  failed = true;
  stage('error','Let’s try that again');
  clearTimeout(timer);
  void cleanup();
  peer?.close();
  batch = []; parts = [];
  el('pairing').hidden = true;
  el('reset').hidden = false;
  status(message);
}
function deadline(ms = 45000) {
  clearTimeout(timer);
  timer = setTimeout(() => fail(), ms);
}
function progress(bytes, size, force = false) {
  const now = performance.now();
  if (!force && now - lastPaint < 200) return;
  lastPaint = now;
  deadline();
  const bar = el('progress');
  bar.hidden = false;
  bar.max = size || 1;
  bar.value = size ? bytes : 1;
  const rate = bytes / Math.max(1, now - started) / 1000;
  el('rate').textContent = (bytes / 1e6).toFixed(1) + ' / ' + (size / 1e6).toFixed(1) + ' MB · ' + rate.toFixed(1) + ' MB/s';
}
function pack(sdp) { return btoa(sdp).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''); }
function unpack(code, type) {
  if (!/^[A-Za-z0-9_-]{1,22000}$/.test(code)) throw Error('Invalid pairing code.');
  const sdp = atob(code.replaceAll('-','+').replaceAll('_','/'));
  if (!sdp.startsWith('v=0') || !sdp.includes('m=application') || sdp.includes('m=audio') || sdp.includes('m=video')) throw Error('Invalid pairing code.');
  return {type, sdp};
}
async function localCode(description) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      const finish = () => { clearTimeout(timeout); peer.removeEventListener('icegatheringstatechange', changed); resolve(); };
      const changed = () => { if (peer.iceGatheringState === 'complete') finish(); };
      const timeout = setTimeout(finish, 5000);
      peer.addEventListener('icegatheringstatechange', changed);
      changed();
    });
  }
  if (!peer.localDescription?.sdp.includes('a=candidate:')) throw Error(wifiHelp);
  return pack(peer.localDescription.sdp);
}
async function sendFile() {
  channel.send(JSON.stringify({name:file.name, size:file.size}));
  const frame = Math.min(peer.sctp?.maxMessageSize || 16384, 32768);
  channel.bufferedAmountLowThreshold = batchSize;
  for (let i = 0; i < file.size; i += batchSize) {
    const data = new Uint8Array(await file.slice(i,i+batchSize).arrayBuffer());
    if (channel.bufferedAmount > 3 * batchSize) {
      await new Promise((resolve, reject) => {
        const cleanup = () => { channel.removeEventListener('bufferedamountlow', drained); channel.removeEventListener('close', closed); };
        const drained = () => { cleanup(); resolve(); };
        const closed = () => { cleanup(); reject(Error(wifiHelp)); };
        channel.addEventListener('bufferedamountlow', drained);
        channel.addEventListener('close', closed);
        if (channel.readyState !== 'open') closed();
        else if (channel.bufferedAmount <= batchSize) drained();
      });
    }
    for (let offset = 0; offset < data.length; offset += frame) channel.send(data.subarray(offset,offset+frame));
    progress(i+data.length,file.size);
  }
  channel.send('end');
}
function complete(text) {
  try {
    const records = JSON.parse(localStorage.getItem('dropbridge-direct-history') || '[]');
    const item = receiving ? metadata : file;
    localStorage.setItem('dropbridge-direct-history', JSON.stringify([{name:item.name, size:item.size, direction:receiving?'receive':'send',date:Date.now()},...(Array.isArray(records)?records:[])].slice(0,24)));
  } catch {}

  finished = true;
  stage('complete',receiving ? 'Your delivery is here' : 'Delivery complete');
  clearTimeout(timer);
  status(text);
}
function receive(data) {
  if (!metadata) {
    const info = JSON.parse(data);
    if (typeof info.name !== 'string' || !Number.isSafeInteger(info.size) || info.size < 0 || info.size > MAX) throw Error();
    metadata = info;
    status('Receiving ' + info.name);
    return;
  }
  if (data === 'end' && received === metadata.size) {
    const blob = new Blob([...parts,...batch], {type:'application/octet-stream'});
    parts = []; batch = [];
    downloadUrl = URL.createObjectURL(blob);
    const link = el('download');
    link.href = downloadUrl;
    link.download = metadata.name || 'download';
    link.hidden = false;
    progress(received,metadata.size,true);
    channel.send('delivered');
    complete('Received ' + metadata.name + '. Select Save file.');
    return;
  }
  if (!(data instanceof ArrayBuffer) || !data.byteLength || received + data.byteLength > metadata.size) throw Error();
  batch.push(data);
  batchBytes += data.byteLength;
  received += data.byteLength;
  if (batchBytes >= batchSize) { parts.push(new Blob(batch)); batch = []; batchBytes = 0; }
  progress(received,metadata.size);
}
function bind(dc) {
  if (channel || dc.label !== 'dropbridge-v1') { dc.close(); return; }
  channel = dc;
  dc.binaryType = 'arraybuffer';
  dc.onopen = () => {
    if(failed || disposed)return;
    void cleanup();
    stage('deliver',receiving ? 'Receiving your file' : 'Your file is on its way');
    started = performance.now();
    deadline();
    el('pairing').hidden = true;
    status(receiving ? 'Connected. Waiting for file.' : 'Sending ' + file.name);
    if (!receiving) sendFile().catch(() => fail());
  };
  dc.onmessage = ({data}) => {
    if (finished || failed) return;
    try {
      if (receiving) receive(data);
      else if (data === 'delivered') { progress(file.size,file.size,true); complete('Delivered to the receiving device.'); peer.close(); }
    } catch { fail('Transfer incomplete. Start again with a new password.'); }
  };
  dc.onclose = dc.onerror = () => fail();
}

async function connectApi(method,id,body,token,etag) {
  const response=await fetch('/api/connect?id='+encodeURIComponent(id),{
    method,cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(etag?{'If-Match':etag}:{})},
    body:body?JSON.stringify(body):undefined,
  });
  if(response.status===204)return null;
  let value;try{value=await response.json();}catch{throw Error('The connection service is unavailable. Try again.');}
  if(!response.ok)throw Error(value.error||'Could not connect. Try again.');
  return value;
}
async function cleanup() {
  const current=room;if(!current?.created)return;
  room=null;
  for(let attempt=0;attempt<2;attempt++)try{await connectApi('DELETE',current.id,null,current.owner);return;}catch{}
}
async function pair() {
  if(!receiving) {
    file=el('source').files[0];
    if(!file||file.size>MAX)return status('Choose one file up to 1 GB.');
  }
  const password=el(receiving?'receive-password':'send-password').value;
  if(password.length<12||password.length>128)return status('Use a transfer password between 12 and 128 characters.');
  el('invite').disabled=el('accept').disabled=true;
  stage('pair',receiving?'Finding your sender':'Preparing your transfer');
  status(receiving?'Checking the transfer password…':'Preparing the direct connection…');
  try {
    const id=await connectionId(password);
    peer=new RTCPeerConnection({iceServers:[]});
    peer.onconnectionstatechange=()=>{if(peer.connectionState==='failed')fail();};
    if(receiving) {
      const waiting=await connectApi('GET',id);
      const offer=await unlockNote(waiting.offer,password);
      const receiverToken=await padWriteToken(waiting.offer,password);
      peer.ondatachannel=event=>bind(event.channel);
      await peer.setRemoteDescription(unpack(offer,'offer'));
      const answer=await protectNote(await localCode(await peer.createAnswer()),password);
      await connectApi('PUT',id,{answer},receiverToken,waiting.etag);
      el('receive-password').value='';
      if(finished||failed||disposed||channel?.readyState==='open')return;
      el('incoming').hidden=true;el('reset').hidden=false;
      status('Password accepted. Connecting to the sender…');deadline();
    } else {
      bind(peer.createDataChannel('dropbridge-v1'));
      const offer=await protectNote(await localCode(await peer.createOffer()),password);
      const receiverToken=await padWriteToken(offer,password),owner=randomSecret();
      const created=await connectApi('POST',id,{offer,receiverToken},owner);
      room={id,owner,created:true};
      if(disposed){void cleanup();return;}
      el('waiting-password').value=password;el('send-password').value='';
      el('outgoing').hidden=true;el('pairing').hidden=false;el('reset').hidden=false;
      stage('pair','Waiting for the receiver');
      status('On the other device, open Receive and enter this password. Keep this page open.');
      deadline(Math.max(1,created.expiresAt-Date.now()));
      while(!failed&&!disposed&&!finished) {
        const joined=await connectApi('GET',id,null,owner);
        if(joined.answer) {
          await peer.setRemoteDescription(unpack(await unlockNote(joined.answer,password),'answer'));
          el('waiting-password').value='';el('pairing').hidden=true;
          if(!finished&&!failed&&channel?.readyState!=='open'){status('Receiver joined. Connecting your devices…');deadline();}return;
        }
        await new Promise(resolve=>setTimeout(resolve,2000));
      }
    }
  } catch(error) {
    if(failed||disposed||finished)return;
    await cleanup();
    if(channel){channel.onclose=channel.onerror=null;}if(peer){peer.onconnectionstatechange=null;peer.close();}
    peer=null;channel=null;clearTimeout(timer);
    el('pairing').hidden=true;el('outgoing').hidden=receiving;el('incoming').hidden=!receiving;
    el('invite').disabled=el('accept').disabled=false;
    stage(receiving?'pair':'choose',receiving?'Try your transfer password again':'Prepare your delivery');
    status(error.name==='TimeoutError'?'The connection service took too long. Please try again.':error.message);
  }
}
selection();
el('incoming').hidden=!receiving;el('outgoing').hidden=receiving;
if(receiving){stage('pair','Receive a file');status('Enter the password from the sender.');el('direct-heading').textContent='Receive';document.title='DropBridge — Receive';document.querySelectorAll('nav a').forEach(a=>{if(a.pathname==='/receive')a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});}
el('invite').onclick=el('accept').onclick=pair;
el('send-password').onkeydown=el('receive-password').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();if(!el(receiving?'accept':'invite').disabled)pair();}};
el('generate-password').onclick=()=>{el('send-password').value=transferPassword();el('send-password').type='text';document.querySelector('[data-show="send-password"]').textContent='Hide';};
document.querySelectorAll('[data-show]').forEach(button=>button.onclick=()=>{const input=el(button.dataset.show);input.type=input.type==='password'?'text':'password';button.textContent=input.type==='password'?'Show':'Hide';});
el('reset').onclick=async()=>{disposed=true;clearTimeout(timer);peer?.close();await cleanup();location.replace(receiving?'/receive':'/direct');};
window.addEventListener('pagehide',()=>{
  disposed=true;clearTimeout(timer);peer?.close();if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  if(room?.created)fetch('/api/connect?id='+room.id,{method:'DELETE',keepalive:true,headers:{Authorization:'Bearer '+room.owner}}).catch(()=>{});
});
el('invite').disabled=el('accept').disabled=false;
if(!window.RTCPeerConnection){el('invite').disabled=el('accept').disabled=true;status('This browser does not support direct connections. Open this page in a browser with WebRTC.');}
