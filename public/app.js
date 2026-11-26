import { CLIP_BYTES, QR_BYTES, clipContent, bytesOf, qrCanvas, wifiContent } from './toolkit.js';
import './scene.js?v=password-transfer1';
import { initPads } from './pad-client.js';
const $ = id => document.getElementById(id);
const pages = new Set(['home','clipboard','qr','activity','guide']);
let activePage = 'home';
function message(text = '', error = false, page = activePage) {
  const node = $(page + '-notice'); if (!node) return;
  node.textContent = text; node.hidden = !text; node.classList.toggle('error',error);
}
function refreshInput(input, counter, limit) { counter.textContent = bytesOf(input.value).toLocaleString() + ' / ' + limit.toLocaleString() + ' bytes'; }
async function pasteInto(input, page, update = () => {}) {
  try { input.value = await navigator.clipboard.readText(); update(); }
  catch { message('Paste into the field using your device keyboard.',false,page); input.focus(); }
}
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url),10000);
}
function paintActivity() {
  let records = []; try { records = JSON.parse(localStorage.getItem('dropbridge-direct-history') || '[]'); } catch {}
  if (!Array.isArray(records)) records = [];
  $('count').textContent = records.length;
  for (const direction of ['send','receive']) $(direction+'-count').textContent = records.filter(r => r.direction === direction).length;
  const query = $('activity-search').value.toLowerCase(), filter = $('activity-filter').value;
  const rows = records.filter(r => String(r.name).toLowerCase().includes(query) && (filter === 'all' || r.direction === filter));
  $('activity').replaceChildren(...rows.map(r => {
    const row = document.createElement('p'); row.textContent = r.name + ' · ' + (r.direction === 'send' ? 'Sent' : 'Received') + ' · ' + new Date(r.date).toLocaleString(); return row;
  }));
  if (!rows.length) $('activity').textContent = records.length ? 'No matching transfers.' : 'No completed direct transfers yet.';
}
function syncPage() {
  const route = location.pathname.replace(/^\/|\/$/g,'') || 'home';
  activePage = pages.has(route) ? route : 'home'; document.body.dataset.view = activePage;
  document.querySelectorAll('[data-page]').forEach(el => el.hidden = el.dataset.page !== activePage);
  document.querySelectorAll('nav a').forEach(a => { if (a.pathname === '/'+activePage) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  document.title = 'DropBridge — ' + (activePage === 'home' ? 'Your toolkit between devices' : activePage[0].toUpperCase()+activePage.slice(1));
  paintActivity();
  if (activePage === 'receive' && location.hash) message('Old cloud links are no longer supported. Ask the sender for a Direct Send invitation.',true);
}
function updateClipComposer() {
  refreshInput($('clip-content'),$('clip-size'),CLIP_BYTES);
  $('clip-label').textContent = {text:'Note',link:'Web link',code:'Code snippet'}[$('clip-kind').value];
}
initPads({message,updateClipComposer,clipContent});
$('clip-kind').onchange = $('clip-content').oninput = updateClipComposer;
$('clip-paste').onclick = () => pasteInto($('clip-content'),'clipboard',updateClipComposer);
const qrEmpty = $('qr-preview').innerHTML;
let studioQR = null;
function updateQRInput() {
  refreshInput($('qr-content'), $('qr-size'), QR_BYTES);
  invalidateQR();
}
function invalidateQR() {
  if (!studioQR) return;
  studioQR = null;
  $('qr-preview').innerHTML = qrEmpty;
  $('qr-save').disabled = true;
}
function updateQRMode() {
  const wifi = $('qr-mode').value === 'wifi';
  $('qr-text-fields').hidden = wifi;
  $('qr-content').disabled = wifi;
  $('qr-wifi-fields').hidden = !wifi;
  $('qr-wifi-fields').disabled = !wifi;
  const open = $('wifi-security').value === 'nopass';
  $('wifi-password-field').hidden = open;
  $('wifi-password').disabled = open;
  invalidateQR();
}
function generateQR() {
  try {
    const value = $('qr-mode').value === 'wifi' ? wifiContent({
      ssid: $('wifi-name').value, security: $('wifi-security').value,
      password: $('wifi-password').value, hidden: $('wifi-hidden').checked,
    }) : $('qr-content').value;
    studioQR = qrCanvas(value, $('qr-palette').value);
    $('qr-preview').replaceChildren(studioQR);
    $('qr-save').disabled = false;
    message('', false, 'qr');
  } catch (error) {
    message(error.message, true, 'qr');
  }
}
$('qr-form').onsubmit = event => { event.preventDefault(); generateQR(); };
$('qr-content').oninput = updateQRInput;
$('qr-mode').onchange = $('wifi-security').onchange = updateQRMode;
$('qr-wifi-fields').oninput = invalidateQR;
$('qr-palette').onchange = () => { if (studioQR) generateQR(); };
$('qr-paste').onclick = () => pasteInto($('qr-content'), 'qr', updateQRInput);
$('qr-reset').onclick = () => {
  $('qr-form').reset();
  updateQRInput();
  updateQRMode();
  message('', false, 'qr');
  $('qr-content').focus();
};
$('qr-save').onclick = () => studioQR?.toBlob(blob => {
  if (blob) saveFile(blob, 'dropbridge-qr.png');
});

$('activity-search').oninput = $('activity-filter').onchange = paintActivity;
function connection() { $('connection').classList.toggle('offline',!navigator.onLine); $('connection').querySelector('span').textContent = navigator.onLine ? 'Online' : 'Offline'; }
window.addEventListener('online',connection); window.addEventListener('offline',connection);
connection(); updateClipComposer(); updateQRInput(); updateQRMode(); syncPage();
