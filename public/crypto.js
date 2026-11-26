export const BLOCK = 1_000_000;
export const MAX = 1_000_000_000;
const utf = new TextEncoder();
export const decodeText = bytes => new TextDecoder().decode(bytes);
export function b64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const unb64 = value => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
export const randomToken = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const keyFrom = raw => crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function seal(key, bytes, label) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf.encode(label) }, key, bytes);
  const envelope = new Uint8Array(encrypted.byteLength + 12);
  envelope.set(iv);
  envelope.set(new Uint8Array(encrypted), 12);
  return envelope;
}
export const open = (key, bytes, label) => crypto.subtle.decrypt(
  { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: utf.encode(label) },
  key, bytes.subarray(12),
);
export const hash = async bytes => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
export const sealManifest = async (key, files) => b64(await seal(key, utf.encode(JSON.stringify(files)), 'manifest-v1'));
export const openManifest = async (key, envelope) => JSON.parse(decodeText(await open(key, unb64(envelope), 'manifest-v1')));
export const numChunks = size => Math.max(1, Math.ceil(size / BLOCK));
export const readChunk = (file, index) => file.slice(index * BLOCK, (index + 1) * BLOCK).arrayBuffer();
export const chunkLabel = (id, file, chunk) => id + '/' + file + '/' + chunk;
export async function describeFile(file) {
  const hashes = [];
  for (let i = 0; i < numChunks(file.size); i++) hashes.push(await hash(await readChunk(file, i)));
  return { name: file.name.slice(0, 255), size: file.size, hashes };
}
