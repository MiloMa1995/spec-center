import fs from 'node:fs';
import {sha,writeFile,fail} from './store.mjs';
import {publishContent,list,pull,resolveCode} from './revisions.mjs';
import {validate} from './validator.mjs';
export const contract=JSON.parse(fs.readFileSync(new URL('./spec-contract.json',import.meta.url),'utf8'));
export function imageAsset(a){
 const m=/^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(a.data||'');if(!m)fail(422,'INVALID_IMAGE');
 const b=Buffer.from(m[2],'base64');
 if(b.toString('base64')!==m[2]||b.length>contract.limits.image_bytes||sha(b)!==a.hash)fail(422,'INVALID_IMAGE');
 const good=m[1]==='png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):m[1]==='jpeg'?b[0]===255&&b[1]===216&&b[2]===255:m[1]==='gif'?/^GIF8[79]a/.test(b.toString('ascii',0,6)):b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 if(!good)fail(422,'INVALID_IMAGE');
 const ext=m[1]==='jpeg'?'jpg':m[1];return {bytes:b,asset:{hash:a.hash,ext,url:'/assets/'+a.hash+'.'+ext,mime:'image/'+m[1],bytes:b.length}};
}
export function dispatch(store,req){
 try{
  let data;
  if(req.op==='guide')data={contract,template:contract.example,example:contract.example};
  else if(req.op==='list')data=list(store,req.project);
  else if(req.op==='pull')data=pull(store,req.code);
  else if(req.op==='resolve')data=resolveCode(store,req.code,req.ids,req.note,req.archive);
  else if(req.op==='publish'){
   if(Buffer.byteLength(JSON.stringify(req.draft))>contract.limits.draft_bytes)fail(413,'DRAFT_LIMIT');
   const result=validate(req.draft,contract);if(!result.ok)throw Object.assign(new Error('VALIDATION_FAILED'),{status:422,code:'VALIDATION_FAILED',errors:result.errors});
   const content=structuredClone(req.draft.content),images=(content.assets||[]).map(imageAsset);
   // Decode and verify every image before any persistent write.
   content.assets=images.map(({asset,bytes})=>{
    const f=store.file(asset.url.slice(1));
    if(fs.existsSync(f)){if(sha(fs.readFileSync(f))!==asset.hash)fail(503,'ASSET_INTEGRITY');}else writeFile(f,bytes);
    return asset;
   });
   for(const section of content.sections){section.tabs??=[];for(const card of section.cards)card.focus??=null;}
   for(const b of content.blocks){b.images??=[];b.previews??=[];}
   data=publishContent(store,content,req.draft,req.baseRev);
  }else fail(400,'UNKNOWN_OPERATION');
  return {ok:true,status:200,latest_schema_version:contract.schema_version,data};
 }catch(e){return {ok:false,status:e.status||(/busy|locked/i.test(e.message)?503:500),latest_schema_version:contract.schema_version,error:{code:e.code||'OPERATION_FAILED',...(e.current_rev!==undefined?{current_rev:e.current_rev}:{}),...(e.errors?{errors:e.errors}:{})}};}
}