import {protectNote,unlockNote,padWriteToken} from './password-note.js';
export function initPads({message,updateClipComposer,clipContent}) {
  const $=id=>document.getElementById(id);
  let generation=0, session=null, dirty=false;
  const tell=(text='',error=false)=>message(text,error,'clipboard');
  const padId=()=>/^#pad=([A-Za-z0-9_-]{24})$/.exec(location.hash)?.[1];
  function view(name) {
    $('note-panel-title').textContent={compose:'Compose a shared pad',result:'Ready to share',unlock:'Protected pad',read:'Shared pad'}[name];
    for(const [id,state] of [['clip-form','compose'],['clip-result','result'],['note-unlock-form','unlock'],['note-reader','read']]) $(id).hidden=name!==state;
  }
  async function api(method,id,data,token,etag) {
    const response=await fetch('/api/pads'+(id?'?id='+encodeURIComponent(id):''),{method,cache:'no-store',headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(etag?{'If-Match':etag}:{})},body:data?JSON.stringify(data):undefined});
    if(response.status===204)return null;
    let result;try{result=await response.json();}catch{throw Error('Could not reach pad storage. Keep this tab open and try again.');}
    if(!response.ok)throw Error(result.error||'Could not save this pad. Keep your draft and try again.');
    return result;
  }
  function lock() {
    generation++;session=null;dirty=false;$('note-text').value='';$('note-password').value='';$('clip-password').value='';
    $('pad-info').textContent='';view(location.hash?'unlock':'compose');tell();
  }
  function showSaved(result) {
    $('pad-info').textContent='Saved '+new Date(result.updatedAt).toLocaleString()+'. Expires '+new Date(result.expiresAt).toLocaleDateString()+'.';
  }
  $('clip-form').onsubmit=async event=>{
    event.preventDefault();const version=++generation;$('clip-submit').disabled=true;tell('Creating your protected pad…');
    try {
      const text=clipContent($('clip-kind').value,$('clip-content').value), password=$('clip-password').value;
      const ciphertext=await protectNote(text,password), token=await padWriteToken(ciphertext,password);
      const result=await api('POST',null,{ciphertext},token);
      if(version!==generation)return;
      const link=location.origin+'/clipboard#pad='+result.id;
      $('note-link').value=link;$('pad-open').href=link;
      $('clip-password').value='';$('clip-content').value='';updateClipComposer();view('result');tell('Pad created. Share its link and send the password separately.');
    }catch(error){if(version===generation)tell(error.message,true);}
    finally{$('clip-submit').disabled=false;}
  };
  $('note-unlock-form').onsubmit=async event=>{
    event.preventDefault();const version=++generation;$('note-unlock').disabled=true;tell('Unlocking your pad…');
    try {
      const id=padId(), password=$('note-password').value;
      if(!id)throw Error('This shared pad link is invalid. Ask for the full link.');
      const result=await api('GET',id), text=await unlockNote(result.ciphertext,password), token=await padWriteToken(result.ciphertext,password);
      if(version!==generation)return;
      session={id,password,token,...result};$('note-password').value='';$('note-text').value=text;dirty=false;view('read');showSaved(result);tell();$('note-reader-title').focus();
    }catch(error){if(version===generation)tell(error.message,true);}
    finally{$('note-unlock').disabled=false;}
  };
  $('note-text').oninput=()=>{dirty=true;tell('Unsaved changes. Select Save changes when you’re ready.');};
  $('pad-save').onclick=async()=>{
    if(!session)return;const current=session,version=generation,text=$('note-text').value;
    $('pad-save').disabled=true;tell('Saving changes…');
    try {
      const ciphertext=await protectNote(text,current.password,current.ciphertext);
      const result=await api('PUT',current.id,{ciphertext},current.token,current.etag);
      if(version!==generation)return;
      session={...current,...result,ciphertext};dirty=$('note-text').value!==text;showSaved(result);tell(dirty?'Saved. You have additional unsaved changes.':'Changes saved. Everyone using this pad link can load this version.');
    }catch(error){if(version===generation)tell(error.message,true);}
    finally{$('pad-save').disabled=false;}
  };
  $('pad-refresh').onclick=async()=>{
    if(!session || (dirty && !confirm('Replace your unsaved draft with the latest saved version? Copy your text first if you want to keep it.')))return;
    const current=session, version=++generation;let edited=false;
    const markEdited=()=>{edited=true;};$('note-text').addEventListener('input',markEdited);$('pad-refresh').disabled=true;tell('Loading latest version…');
    try {
      const result=await api('GET',current.id),text=await unlockNote(result.ciphertext,current.password);
      if(version!==generation)return;
      if(edited){tell('You edited while loading. Your draft is preserved; select Load latest again.',true);return;}
      session={...current,...result};$('note-text').value=text;dirty=false;showSaved(result);tell('Latest saved version loaded.');
    }catch(error){if(version===generation)tell(error.message,true);}
    finally{$('note-text').removeEventListener('input',markEdited);$('pad-refresh').disabled=false;}
  };
  $('pad-delete').onclick=async()=>{
    if(!session || !confirm('Delete this shared pad for everyone? This cannot be undone.'))return;
    const current=session,version=generation;$('pad-delete').disabled=true;
    try{await api('DELETE',current.id,null,current.token,current.etag);if(version!==generation)return;history.replaceState(null,'','/clipboard');lock();tell('Pad deleted.');}
    catch(error){if(version===generation)tell(error.message,true);}
    finally{$('pad-delete').disabled=false;}
  };
  async function copyField(id,success) {
    try{await navigator.clipboard.writeText($(id).value);tell(success);}
    catch{$(id).focus();$(id).select();tell('Copy the selected text using your device keyboard.');}
  }
  $('note-copy-link').onclick=()=>copyField('note-link','Pad link copied. Send the password separately.');
  $('note-copy-text').onclick=()=>copyField('note-text','Text copied.');
  $('pad-share').onclick=async()=>{try{await navigator.clipboard.writeText(location.origin+'/clipboard#pad='+session.id);tell('Pad link copied. Send the password separately.');}catch{tell('Copy the pad link from the address bar.');}};
  $('note-lock').onclick=()=>{if(dirty&&!confirm('Lock this pad and discard your unsaved changes?'))return;lock();$('note-password').focus();};
  $('note-new').onclick=()=>{$('note-link').value='';view('compose');tell();$('clip-content').focus();};
  $('clip-clear').onclick=()=>{generation++;$('clip-content').value='';$('clip-password').value='';updateClipComposer();tell();$('clip-content').focus();};
  window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
  window.addEventListener('hashchange',lock);
  window.addEventListener('pagehide',()=>{generation++;session=null;dirty=false;$('note-text').value='';$('note-password').value='';$('clip-password').value='';});
  window.addEventListener('pageshow',()=>{if(location.pathname.replace(/\/$/,'')==='/clipboard')lock();});
  if(location.pathname.replace(/\/$/,'')==='/clipboard')lock();
}
