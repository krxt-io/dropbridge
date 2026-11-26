export function makeApp(assets) {
  return { async fetch(request) {
    const url = new URL(request.url), path = url.pathname.replace(/\/$/,'') || '/';
    if (path.startsWith('/api/')) return Response.json({error:'Cloud transfers have been removed. Use Direct Send.'},{status:410});
    if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed',{status:405});
    const name = ['/direct','/send','/receive'].includes(path) ? '/direct.html' : ['/', '/clipboard','/qr','/activity','/guide'].includes(path) ? '/index.html' : path;
    const asset = assets[name];
    if (!asset) return new Response('Not found',{status:404});
    return new Response(request.method === 'HEAD' ? null : asset.bytes,{headers:{'Content-Type':asset.type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
  }};
}
