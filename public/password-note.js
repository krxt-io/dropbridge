const encoder = new TextEncoder();
const MAX_BYTES = 24_000;
const header = encoder.encode('DropBridge password note v1');

async function passwordKey(password, salt) {
  if (!globalThis.crypto?.subtle) throw new Error('Open this page over HTTPS to use password-protected notes.');
  if (typeof password !== 'string' || password.length < 10 || password.length > 256) throw new Error('Use a password between 10 and 256 characters.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:600_000, hash:'SHA-256'}, material,
    {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}

export async function protectNote(text, password, priorCode = null) {
  const bytes = encoder.encode(text);
  if ((!priorCode && !text.trim()) || bytes.length > MAX_BYTES) throw new Error('Enter text up to 24,000 bytes.');
  const salt = priorCode ? decode(priorCode).slice(1,17) : crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await passwordKey(password, salt);
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},key,bytes));
  const payload = new Uint8Array(29 + encrypted.length);
  payload[0] = 1; payload.set(salt,1); payload.set(iv,17); payload.set(encrypted,29);
  return btoa(String.fromCharCode(...payload)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

function decode(code) {
  if (!/^[A-Za-z0-9_-]{60,32060}$/.test(code)) throw new Error('This note link is incomplete or invalid. Ask for the full link.');
  let payload;
  try { payload = Uint8Array.from(atob(code.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0)); }
  catch { throw new Error('This note link is incomplete or invalid. Ask for the full link.'); }
  if (payload[0] !== 1 || payload.length < 45 || payload.length > 24045) throw new Error('This note link is incomplete or unsupported.');
  return payload;
}

export async function padWriteToken(code, password) {
  const salt = new Uint8Array([...decode(code).slice(1,17),...encoder.encode('DropBridge pad write authorization')]);
  const material = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bytes = new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:600_000,hash:'SHA-256'},material,256));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

export async function unlockNote(code, password) {
  const payload = decode(code);
  const key = await passwordKey(password,payload.slice(1,17));
  try {
    const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.slice(17,29),additionalData:header},key,payload.slice(29));
    return new TextDecoder('utf-8',{fatal:true}).decode(plain);
  } catch { throw new Error('Wrong password or a damaged note link. Try again with the full link.'); }
}
