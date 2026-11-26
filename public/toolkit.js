const encoder = new TextEncoder();

export const CLIP_BYTES = 24_000;
export const QR_BYTES = 512;
export const clipKinds = Object.freeze({
  text: 'Text note',
  link: 'Web link',
  code: 'Code snippet',
});
export const isClipKind = kind => Object.hasOwn(clipKinds, kind);
export const bytesOf = value => encoder.encode(value).byteLength;

export function webUrl(value) {
  if (!/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

export function clipContent(kind, value) {
  if (!isClipKind(kind)) throw new Error('Choose a supported clipboard type.');
  if (!value.trim()) throw new Error('Enter something to share.');
  if (bytesOf(value) > CLIP_BYTES) throw new Error('Keep clipboard content under 24 KB.');
  if (kind === 'link') {
    const url = webUrl(value);
    if (!url) throw new Error('Enter a complete HTTP or HTTPS URL.');
    if (bytesOf(url.href) > CLIP_BYTES) throw new Error('This URL is too long to share.');
    return url.href;
  }
  return value;
}

export const qrPalettes = Object.freeze({
  ink: ['#211536', '#ffffff'],
  peach: ['#29170e', '#ffdfb4'],
  lime: ['#182035', '#ecffbf'],
  blue: ['#171147', '#e7eaff'],
});

export function wifiContent({ ssid, security, password, hidden }) {
  if (!ssid || bytesOf(ssid) > 32) throw new Error('Enter a network name up to 32 bytes.');
  if (!['WPA', 'nopass'].includes(security)) throw new Error('Choose a network security type.');
  if (security === 'WPA' && !password) throw new Error('Enter the network password.');
  const escape = value => value.replace(/[\\;,":]/g, char => '\\' + char);
  return 'WIFI:T:' + security + ';S:' + escape(ssid) + ';' +
    (security === 'WPA' ? 'P:' + escape(password) + ';' : '') + (hidden ? 'H:true;' : '') + ';';
}

export function qrCanvas(value, palette = 'ink', maxBytes = QR_BYTES) {
  if (!value.trim() || bytesOf(value) > maxBytes) throw new Error('Enter text or a link up to 512 bytes.');
  const library = globalThis.qrcode;
  const qr = library(0, 'M');
  const previousEncoding = library.stringToBytes;
  try {
    library.stringToBytes = text => Array.from(encoder.encode(text));
    qr.addData(value, 'Byte');
    qr.make();
  } finally {
    library.stringToBytes = previousEncoding;
  }
  const n = qr.getModuleCount();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (n + 8) * 8;
  canvas.setAttribute('aria-label', 'Scannable QR code');
  canvas.setAttribute('role', 'img');
  const [ink, paper] = qrPalettes[palette] || qrPalettes.ink;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser could not render a QR code.');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ink;
  for (let row = 0; row < n; row++) {
    for (let column = 0; column < n; column++) {
      if (qr.isDark(row, column)) ctx.fillRect((column + 4) * 8, (row + 4) * 8, 8, 8);
    }
  }
  return canvas;
}
