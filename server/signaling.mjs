import {createHash,timingSafeEqual} from 'node:crypto';
const hash=value=>createHash('sha256').update(value).digest('hex');
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const authorized=(token,expected)=>tokenPattern.test(token||'')&&timingSafeEqual(Buffer.from(hash(token),'hex'),Buffer.from(expected,'hex'));
function encrypted(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{60,32060}$/.test(value))return false;const bytes=Buffer.from(value,'base64url');return bytes[0]===1&&bytes.length>=45&&bytes.length<=24045;}
export function signalingService(store,{now=Date.now}={}) {
  return async request=>{
    const url=new URL(request.url),id=url.searchParams.get('id'),method=request.method;
    if(!tokenPattern.test(id||''))return reply({error:'Invalid connection request.'},400);
    if(!['GET','POST','PUT','DELETE'].includes(method))return reply({error:'Method not allowed.'},405);
    if(method!=='GET'&&request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return reply({error:'Connect from this site.'},403);
    const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
    if(method!=='GET'&&!tokenPattern.test(token||''))return reply({error:'Connection authorization required.'},403);
    try {
      const record=await store.get(id),active=record&&record.doc.expiresAt>now();
      if(method==='GET') {
        if(!active)return reply({error:'No waiting sender found. Check the password and ask the sender to start again.'},404);
        if(token) {
          if(!authorized(token,record.doc.ownerHash))return reply({error:'This connection belongs to another sender.'},403);
          return reply({answer:record.doc.answer,expiresAt:record.doc.expiresAt});
        }
        if(record.doc.answer)return reply({error:'This transfer already has a receiver. Ask for a new transfer password.'},409);
        return reply({offer:record.doc.offer,etag:record.etag,expiresAt:record.doc.expiresAt});
      }
      if(method==='DELETE') {
        if(!record)return new Response(null,{status:204});
        if(!authorized(token,record.doc.ownerHash))return reply({error:'Only the sender can cancel this connection.'},403);
        await store.delete(id,record.etag);return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
      }
      if(method==='POST'&&active)return reply({error:'That password is already in use. Choose a different transfer password.'},409);
      if(method==='PUT') {
        if(!active)return reply({error:'This transfer expired. Ask the sender to start again.'},404);
        if(!authorized(token,record.doc.receiverHash))return reply({error:'Incorrect transfer password.'},403);
        if(record.doc.answer||request.headers.get('if-match')!==record.etag)return reply({error:'Another receiver joined this transfer. Ask the sender to start again.'},409);
      }
      if(Number(request.headers.get('content-length'))>65000)return reply({error:'Connection details are too large.'},413);
      const chunks=[];let size=0;for await(const chunk of request.body||[]){size+=chunk.byteLength;if(size>65000)return reply({error:'Connection details are too large.'},413);chunks.push(chunk);}
      let data;try{data=JSON.parse(Buffer.concat(chunks).toString());}catch{return reply({error:'Invalid connection data.'},400);}
      if(method==='POST') {
        if(!encrypted(data.offer)||!tokenPattern.test(data.receiverToken||''))return reply({error:'Invalid connection data.'},400);
        const doc={offer:data.offer,answer:null,ownerHash:hash(token),receiverHash:hash(data.receiverToken),expiresAt:now()+600_000};
        await store.put(id,doc,record?.etag);return reply({expiresAt:doc.expiresAt},201);
      }
      if(!encrypted(data.answer))return reply({error:'Invalid connection data.'},400);
      await store.put(id,{...record.doc,answer:data.answer},record.etag);return reply({connected:true});
    }catch(error){
      if(error.status===409)return reply({error:'This connection changed. Choose a new transfer password and try again.'},409);
      return reply({error:'Could not reach the connection service. Please try again.'},503);
    }
  };
}
