import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
const maxBody=33_000, lifetime=30*24*60*60*1000;
const digest=value=>createHash('sha256').update(value).digest('hex');
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function memoryPads() {
  const records=new Map();
  return {
    async get(id){return records.get(id)||null;},
    async put(id,doc,etag){
      if(etag !== undefined && records.get(id)?.etag !== etag) throw Object.assign(Error('Conflict'),{status:409});
      if(etag === undefined && records.has(id)) throw Object.assign(Error('Conflict'),{status:409});
      const next={doc:structuredClone(doc),etag:'"'+randomBytes(16).toString('hex')+'"'};records.set(id,next);return next.etag;
    },
    async delete(id,etag){if(records.get(id)?.etag !== etag)throw Object.assign(Error('Conflict'),{status:409});records.delete(id);},
  };
}
export function padService(store) {
  return async request=>{
    const url=new URL(request.url), id=url.searchParams.get('id');
    const method=request.method;
    if(!['GET','POST','PUT','DELETE'].includes(method))return reply({error:'Method not allowed.'},405);
    if(method !== 'GET' && request.headers.get('origin') && request.headers.get('origin') !== url.origin)return reply({error:'Use this site to save a pad.'},403);
    if((method !== 'POST' && !/^[A-Za-z0-9_-]{24}$/.test(id||'')) || (method==='POST' && id))return reply({error:'Invalid pad link.'},400);
    const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
    if(method !== 'GET' && !/^[A-Za-z0-9_-]{43}$/.test(token||''))return reply({error:'Unlock the pad before changing it.'},403);
    try {
      let existing;
      if(method !== 'POST') {
        existing=await store.get(id);
        if(!existing || existing.doc.expiresAt<Date.now())return reply({error:'This pad has expired or was deleted.'},404);
        if(method==='GET')return reply({ciphertext:existing.doc.ciphertext,etag:existing.etag,updatedAt:existing.doc.updatedAt,expiresAt:existing.doc.expiresAt});
        if(!timingSafeEqual(Buffer.from(digest(token),'hex'),Buffer.from(existing.doc.authHash,'hex')))return reply({error:'Unlock the pad before changing it.'},403);
        if(request.headers.get('if-match') !== existing.etag)return reply({error:'Someone saved a newer version. Copy your draft, then load the latest version.'},409);
        if(method==='DELETE') {await store.delete(id,existing.etag);return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});}
      }
      if(Number(request.headers.get('content-length'))>maxBody)return reply({error:'Keep pads under 24 KB.'},413);
      let size=0;const chunks=[];
      for await(const chunk of request.body||[]) {size+=chunk.byteLength;if(size>maxBody)return reply({error:'Keep pads under 24 KB.'},413);chunks.push(chunk);}
      let data;try{data=JSON.parse(Buffer.concat(chunks).toString());}catch{return reply({error:'Invalid pad data.'},400);}
      if(typeof data.ciphertext !== 'string' || !/^[A-Za-z0-9_-]{60,32060}$/.test(data.ciphertext))return reply({error:'Invalid encrypted pad.'},400);
      const bytes=Buffer.from(data.ciphertext,'base64url');
      if(bytes[0]!==1 || bytes.length<45 || bytes.length>24045)return reply({error:'Invalid encrypted pad.'},400);
      if(existing && !bytes.subarray(1,17).equals(Buffer.from(existing.doc.ciphertext,'base64url').subarray(1,17)))return reply({error:'The pad encryption settings cannot change.'},400);
      const padId=id||randomBytes(18).toString('base64url'), now=Date.now();
      const doc={ciphertext:data.ciphertext,authHash:existing?.doc.authHash||digest(token),updatedAt:now,expiresAt:now+lifetime};
      const etag=await store.put(padId,doc,existing?.etag);
      return reply({id:padId,etag,updatedAt:now,expiresAt:doc.expiresAt},method==='POST'?201:200);
    } catch(error) {
      if(error.status===409 || error.name==='BlobPreconditionFailedError')return reply({error:'Someone saved a newer version. Copy your draft, then load the latest version.'},409);
      return reply({error:'Pad storage is unavailable. Your unsaved text is still in the editor; copy it before leaving.'},503);
    }
  };
}
