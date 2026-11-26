import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import './build.mjs';
import {padService,memoryPads} from '../server/pads.mjs';
const pads=padService(memoryPads());
import {signalingService} from '../server/signaling.mjs';
const signaling=signalingService(memoryPads());

const app = (await import('../dist/server/index.js')).default;
const host = process.env.DROPBRIDGE_HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
const origin = process.env.DROPBRIDGE_ORIGIN;
const server = createServer(async (req, res) => {
  try {
    const headers = new Headers(req.headers);
    headers.delete('CF-Connecting-IP');
    if (req.socket.remoteAddress) headers.set('CF-Connecting-IP', req.socket.remoteAddress);
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Readable.toWeb(req);
    const request = new Request(new URL(req.url, origin || 'http://' + req.headers.host), {
      method: req.method, headers, body, duplex: 'half',
    });
    const reply = new URL(request.url).pathname === '/api/connect' ? await signaling(request) : new URL(request.url).pathname === '/api/pads' ? await pads(request) : await app.fetch(request, {}, { waitUntil: promise => promise.catch(console.error) });
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    if (reply.body) await pipeline(Readable.fromWeb(reply.body), res);
    else res.end();
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.listen(port, host, () => console.log('DropBridge ready at ' + (origin || 'http://' + host + ':' + port)));
