import {sourceDestinations} from './spec-sources.mjs';
import {checkRevision} from '../public/revision-diff.js';
import {fail,sha} from './store.mjs';
export const prefix='SPEC_REVIEW_V1:';
export function reviewRecord(content){
 const records=(content.metadata||[]).filter(s=>s.startsWith(prefix));
 if(records.length>1)fail(422,'REVIEW_RECORD_CONFLICT');
 try{return records.length?JSON.parse(records[0].slice(prefix.length)):null;}catch{fail(422,'INVALID_REVIEW_RECORD');}
}
export function guardPublish(store,req,content){
 // Records can only be generated from current server state, never supplied in a draft.
 if(reviewRecord(content))fail(422,'REVIEW_RECORD_RESERVED');
 if(!req.review)return null;
 const {baseCode,handling}=req.review;
 if(!Array.isArray(handling)||handling.length>100)fail(422,'INVALID_HANDLING');
 const base=store.getByCode?store.getByCode(baseCode):store.get('SELECT * FROM prd_docs WHERE full_code=?',baseCode);
 const key=(req.draft.project_code??req.draft.project)+'-'+(req.draft.system_version??req.draft.version)+'-'+(store.getByCode&&req.draft.doc_type==='baseline'?'baseline':req.draft.seq);
 if(!base||base.spec_key!==key||Number(String(req.baseRev).replace(/^R/,''))!==base.rev||Number(String(req.draft.rev).replace(/^R/,''))!==base.rev+1)fail(409,'REVIEW_BASE_CONFLICT');
 for(const h of handling)if(!Number.isSafeInteger(h.id)||typeof h.reason!=='string'||!h.reason.trim()||h.reason.length>2000||!['implemented','defer','decline'].includes(h.action)||!Array.isArray(h.evidence)||h.evidence.some(e=>typeof e!=='string'||e.length>500))fail(422,'INVALID_HANDLING');
 if(new Set(handling.map(h=>h.id)).size!==handling.length)fail(422,'DUPLICATE_HANDLING');
 const annotations=store.annotations(base.id);
 if(handling.some(h=>!annotations.some(n=>n.id===h.id&&n.status==='open')))fail(409,'REVIEW_NOTE_CONFLICT');
 const result=checkRevision(store.content(base),content,annotations,handling);
 if(!result.ok)throw Object.assign(Error('REVIEW_CONTRADICTION'),{status:409,code:'REVIEW_CONTRADICTION',errors:result.findings,review_url:'/review/'+baseCode});
 const record={baseCode,handling,findings:result.findings};
 content.metadata??=[];content.metadata.push(prefix+JSON.stringify(record));
 return record;
}
export function guardResolve(store,req){
 if(store.getByCode){
  const base=store.getByCode(req.code);
  if(store.doc(base.id).is_frozen)fail(409,'FROZEN_REVISION');
  for(const id of req.ids||[])if(store.get('SELECT 1 FROM source_links WHERE annotation_id=?',id))fail(409,'SOURCE_NOT_LAUNCHED');
  return;
 }
 const base=store.get('SELECT * FROM prd_docs WHERE full_code=?',req.code);
 if(!base)return;const destinations=sourceDestinations(store,base);for(const id of req.ids||[])if(destinations.some(d=>d.ids.includes(id))&&!destinations.some(d=>d.ids.includes(id)&&store.get('SELECT status FROM prd_docs WHERE full_code=?',d.destination)?.status==='launched'&&d.destination.includes('-999@')))fail(409,'SOURCE_NOT_LAUNCHED');
 const next=store.get('SELECT * FROM prd_docs WHERE spec_key=? AND rev=?',base.spec_key,base.rev+1);
 if(!next)return;
 const content=store.content(next),record=reviewRecord(content);
 if(!record||record.baseCode!==req.code)return;
 if(req.readback!==sha(JSON.stringify(content)))fail(409,'REVIEW_READBACK_REQUIRED');
 for(const id of req.ids||[]){
  const h=record.handling.find(h=>h.id===id);
  if(!h||h.action!=='implemented'||record.findings.some(f=>f.id===id))fail(409,'REVIEW_NOT_VERIFIED');
 }
 req.note=`${next.full_code}: `+req.ids.map(id=>{const h=record.handling.find(h=>h.id===id);return '#'+id+' '+h.reason+' ['+h.evidence.join(', ')+']';}).join('; ');
}
