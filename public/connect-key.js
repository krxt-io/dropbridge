const encoder=new TextEncoder();
const base64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
export function randomSecret(){return base64(crypto.getRandomValues(new Uint8Array(32)));}
export function transferPassword(){return [...crypto.getRandomValues(new Uint8Array(12))].map(v=>v.toString(16).padStart(2,'0')).join('').match(/.{4}/g).join('-');}
export async function connectionId(password) {
  if(typeof password!=='string'||password.length<12||password.length>128)throw Error('Use a transfer password between 12 and 128 characters.');
  if(!globalThis.crypto?.subtle)throw Error('Open this page over HTTPS to connect securely.');
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  return base64(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode('DropBridge direct rendezvous v1'),iterations:600_000,hash:'SHA-256'},material,256)));
}
