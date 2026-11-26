import { mkdir, readFile, writeFile } from 'node:fs/promises';

const types = {
  'connect-key.js': 'text/javascript; charset=utf-8',
  'pad-client.js': 'text/javascript; charset=utf-8',
  'password-note.js': 'text/javascript; charset=utf-8',
  'direct.html': 'text/html; charset=utf-8',
  'direct.js': 'text/javascript; charset=utf-8',
  'index.html': 'text/html; charset=utf-8',
  'console.css': 'text/css; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'toolkit.js': 'text/javascript; charset=utf-8',
  'scene.js': 'text/javascript; charset=utf-8',
  'qrcode.js': 'text/javascript; charset=utf-8',
  'airmail-pointer.png': 'image/png',
  'airmail-action.png': 'image/png',
  'mark.svg': 'image/svg+xml',
};
const assets = await Promise.all(Object.entries(types).map(async ([name, type]) => {
  const body = await readFile(new URL('../public/' + name, import.meta.url));
  return JSON.stringify('/' + name) + ': {type:' + JSON.stringify(type) +
    ', bytes:Uint8Array.from(atob(' + JSON.stringify(body.toString('base64')) + '), b=>b.charCodeAt(0))}';
}));
const source = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
await mkdir(new URL('../dist/server/', import.meta.url), { recursive: true });
await mkdir(new URL('../dist/.openai/', import.meta.url), { recursive: true });
await writeFile(new URL('../dist/server/index.js', import.meta.url), source + '\nexport default makeApp({\n' + assets.join(',\n') + '\n});\n');
const manifest = await readFile(new URL('../.openai/hosting.json', import.meta.url), 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return JSON.stringify({ d1: null, r2: null });
});
await writeFile(new URL('../dist/.openai/hosting.json', import.meta.url), manifest);
