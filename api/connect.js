import {get,put,del,BlobPreconditionFailedError} from '@vercel/blob';
import {Readable} from 'node:stream';
import {signalingService} from '../server/signaling.mjs';
const path=id=>'dropbridge/connections/v1/'+id+'.json';
async function conditional(action){try{return await action();}catch(error){if(error instanceof BlobPreconditionFailedError||/already exists/i.test(error.message))error.status=409;throw error;}}
const service=signalingService({
  async get(id){const result=await get(path(id),{access:'private',useCache:false,headers:{'accept-encoding':'identity'}});if(!result||result.statusCode!==200)return null;return {doc:await new Response(result.stream).json(),etag:result.blob.etag};},
  async put(id,doc,etag){const result=await conditional(()=>put(path(id),JSON.stringify(doc),{access:'private',addRandomSuffix:false,allowOverwrite:etag!==undefined,ifMatch:etag,contentType:'application/octet-stream',...(etag===undefined?{ttlDays:1}:{})}));return result.etag;},
  async delete(id,etag){await conditional(()=>del(path(id),{ifMatch:etag}));},
});
export default async function handler(req,res){
  const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(','):value);
  const body=['GET','HEAD'].includes(req.method)?undefined:req.body!==undefined?(typeof req.body==='string'?req.body:JSON.stringify(req.body)):Readable.toWeb(req);
  const response=await service(new Request(new URL(req.url,'https://'+req.headers.host),{method:req.method,headers,body,duplex:'half'}));
  res.statusCode=response.status;for(const [key,value] of response.headers)res.setHeader(key,value);res.end(await response.text());
}
