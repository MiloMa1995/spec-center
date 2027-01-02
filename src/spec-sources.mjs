import {fail} from './store.mjs';
export const sourcePrefix='SPEC_SOURCE_V1:';
export function sources(content){
 return (content.metadata||[]).filter(s=>s.startsWith(sourcePrefix)).map(s=>{
  const match=/^SPEC_SOURCE_V1:([A-Z][A-Z0-9_-]+-V\d+\.\d+\.\d+-(?:999|baseline)@R[1-9]\d*):([1-9]\d*(?:,[1-9]\d*)*)$/.exec(s);
  if(!match)fail(422,'INVALID_SOURCE');
  const ids=match[2].split(',').map(Number);if(ids.some(n=>!Number.isSafeInteger(n))||new Set(ids).size!==ids.length)fail(422,'INVALID_SOURCE');
  return {code:match[1],ids};
 });
}
export function validateSources(store,draft){
 for(const source of sources(draft.content)){
  const d=store.getByCode?store.getByCode(source.code):store.get('SELECT * FROM prd_docs WHERE full_code=?',source.code);
  let inheritedBaselineSource=false;
  if(store.getByCode&&d?.status==='superseded'&&draft.doc_type==='baseline'){
   const target=store.get(`SELECT p.id,r.id revision_id FROM prds p JOIN prd_revisions r ON r.prd_id=p.id
    WHERE p.project_code=? AND p.version=? AND p.doc_type='baseline' AND p.status='online'
    ORDER BY r.rev DESC LIMIT 1`,draft.project_code??draft.project,draft.system_version??draft.version);
   inheritedBaselineSource=!!target&&target.id!==d.prd_id&&source.ids.every(id=>store.get('SELECT 1 FROM source_links WHERE annotation_id=? AND target_revision_id=?',id,target.revision_id));
  }
  if(!d||d.project_code!==(draft.project_code??draft.project)||(store.getByCode?d.doc_type!=='baseline'||!(d.status==='online'||inheritedBaselineSource):d.status!=='launched'))fail(422,'INVALID_SOURCE');
  const notes=store.annotations(d.id);if(source.ids.some(id=>!notes.some(n=>n.id===id)))fail(422,'INVALID_SOURCE_NOTE');
 }
}
export function sourceDestinations(store,d){
 if(store.getByCode)return store.detail(d.id).destinations;
 const result=[];
 for(const target of store.all('SELECT * FROM prd_docs WHERE project_code=? AND id<>? ORDER BY id DESC',d.project_code,d.id))for(const source of sources(store.content(target)))if(source.code===d.full_code)result.push({...source,destination:target.full_code});
 return result;
}
