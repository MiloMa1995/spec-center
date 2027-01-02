import {validateSources} from './spec-sources.mjs';
import fs from 'node:fs';
import {sha,writeFile,fail} from './store.mjs';
import {publishContent,list,pull,resolveCode} from './revisions.mjs';
import {validate} from './validator.mjs';
import {guardPublish,guardResolve} from './review-guard.mjs';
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
  else if(req.op==='project.list'&&store.listDocs)data=store.all('SELECT p.*,f.subtitle FROM projects p LEFT JOIN project_profiles f USING(project_code) ORDER BY p.project_code');
  else if(req.op==='project.register'&&store.registerProject)data=store.registerProject(req.project);
  else if(req.op==='launch'&&store.launch)data=store.launch(req.key,{waiver_reason:req.waiver_reason},process.env.USERNAME||'controlled-cli');
  else if(req.op==='list')data=list(store,req.project);
  else if(req.op==='pull')data=pull(store,req.code);
  else if(req.op==='resolve'){guardResolve(store,req);data=resolveCode(store,req.code,req.ids,req.note,req.archive);}
  else if(req.op==='publish'){
   if(Buffer.byteLength(JSON.stringify(req.draft))>contract.limits.draft_bytes)fail(413,'DRAFT_LIMIT');
   let validationDraft=req.draft;
   if(store.publish&&req.draft.schema_version==='v1.0'){
    const {doc_type,code_sha,incorporated_ids,...legacy}=req.draft;
    validationDraft={...legacy,seq:doc_type==='baseline'?'999':legacy.seq,rev:typeof legacy.rev==='number'?'R'+legacy.rev:legacy.rev};
   }
   const result=validate(validationDraft,contract);if(!result.ok)throw Object.assign(new Error('VALIDATION_FAILED'),{status:422,code:'VALIDATION_FAILED',errors:result.errors});
   if(store.publish&&!store.get('SELECT 1 FROM projects WHERE project_code=?',req.draft.project_code??req.draft.project))fail(422,'PROJECT_NOT_REGISTERED');
   validateSources(store,req.draft);const content=structuredClone(req.draft.content);
   for(const section of content.sections){section.tabs??=[];for(const card of section.cards)card.focus??=null;}
   for(const b of content.blocks){b.images??=[];b.previews??=[];}
   const review=guardPublish(store,req,content),images=(content.assets||[]).map(imageAsset);
   // Decode and verify every image before any persistent write.
   content.assets=images.map(({asset,bytes})=>{
    const f=store.file(asset.url.slice(1));
    if(fs.existsSync(f)){if(sha(fs.readFileSync(f))!==asset.hash)fail(503,'ASSET_INTEGRITY');}else writeFile(f,bytes);
    return asset;
   });
   const incorporated=store.publish&&review?review.handling.filter(h=>h.action==='implemented').map(h=>h.id):[];
   if(store.publish&&req.draft.incorporated_ids?.some(id=>!incorporated.includes(id)))fail(409,'REVIEW_NOT_VERIFIED');
   data=publishContent(store,content,{...req.draft,...(store.publish?{incorporated_ids:incorporated}:{})},req.baseRev);
   if(review)data.review=review;
  }else fail(400,'UNKNOWN_OPERATION');
  return {ok:true,status:200,latest_schema_version:contract.schema_version,data};
 }catch(e){return {ok:false,status:e.status||(/busy|locked/i.test(e.message)?503:500),latest_schema_version:contract.schema_version,error:{code:e.code||'OPERATION_FAILED',...(e.review_url?{review_url:e.review_url}:{}),...(e.current_rev!==undefined?{current_rev:e.current_rev}:{}),...(e.errors?{errors:e.errors}:{})}};}
}
