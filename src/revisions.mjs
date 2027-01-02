import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {identity,parseCode} from './identity.mjs';
import {parseV3Code} from './store-v3.mjs';
import {sha,writeFile,fail,now,publicAnn} from './store.mjs';
export function publishContent(store,content,meta,baseRev){
 if(store.publish)return store.publish({...meta,doc_type:meta.doc_type||(meta.seq==='999'?'baseline':'iteration'),content},{expected_rev:baseRev===undefined?undefined:Number(String(baseRev).replace(/^R/,'')),incorporated_ids:meta.incorporated_ids||[]});
 const code=identity(meta.project,meta.version,meta.seq,meta.rev);
 return store.tx(()=>{
  const latest=store.get('SELECT MAX(rev) rev FROM prd_docs WHERE spec_key=?',code.spec_key).rev;
  const conflict=reason=>{const e=Object.assign(new Error(reason),{status:409,code:reason,current_rev:latest?'R'+latest:null});throw e;};
  if(store.get('SELECT 1 FROM prd_docs WHERE full_code=?',code.full_code))conflict('FULL_CODE_EXISTS');
  if(latest===null?(baseRev!==undefined||code.rev!==1):(baseRev!=='R'+latest||code.rev!==latest+1))conflict('REV_CONFLICT');
  const bytes=JSON.stringify(content),rel='docs/'+randomUUID()+'.json';
  store.run('INSERT INTO projects VALUES(?,?) ON CONFLICT(project_code) DO NOTHING',meta.project,meta.name||meta.project);
  writeFile(store.file(rel),bytes);
  try{
   const r=store.run('INSERT INTO prd_docs(project_code,version,title,imported_at,doc_path,source_sha256,spec_key,rev,full_code,schema_version) VALUES(?,?,?,?,?,?,?,?,?,?)',meta.project,meta.version,meta.title,now(),rel,meta.source_sha256||sha(bytes),code.spec_key,code.rev,code.full_code,meta.schema_version||'v1.0');
   return {id:Number(r.lastInsertRowid),...code};
  }catch(e){fs.renameSync(store.file(rel),store.file('quarantine/'+randomUUID()));throw e;}
 });
}
export function list(store,project){
 if(store.listDocs)return store.listDocs({project,all:true});
 if(project!==undefined&&!/^[A-Z][A-Z0-9_-]{1,30}$/.test(project))fail(400,'PROJECT_CODE');
 return store.all(`SELECT d.id,d.project_code,d.version,d.title,d.full_code,d.rev,d.spec_key,d.status,d.is_archived,d.imported_at,
 (SELECT MAX(rev) FROM prd_docs r WHERE r.spec_key=d.spec_key) current_rev,
 (SELECT COUNT(*) FROM annotations a WHERE a.doc_id=d.id AND a.status='open') open_count
 FROM prd_docs d${project?' WHERE project_code=?':''} ORDER BY spec_key,rev`,...(project?[project]:[]));
}
export function pull(store,code){
 if(store.getByCode)return store.tx(()=>{
  const d=store.getByCode(code),content=store.content(d),readback=sha(JSON.stringify(content));
  content.assets=content.assets.map(a=>{const bytes=fs.readFileSync(store.file(a.url.slice(1)));if(sha(bytes)!==a.hash)fail(503,'ASSET_INTEGRITY');return {hash:a.hash,data:'data:'+a.mime+';base64,'+bytes.toString('base64')};});
  content.metadata=content.metadata?.filter(s=>!s.startsWith('SPEC_REVIEW_V1:'));
  return {draft:{schema_version:d.schema_version,project:d.project_code,version:d.version,doc_type:d.doc_type,seq:d.seq,rev:'R'+d.rev,code_sha:d.code_sha,title:d.title,content},readback,annotations:store.annotations(d.id).filter(a=>a.status==='open')};
 });
 parseCode(code);return store.tx(()=>{
  const d=store.get('SELECT * FROM prd_docs WHERE full_code=?',code);if(!d)fail(404,'NOT_FOUND');
  const content=store.content(d);
  content.assets=content.assets.map(a=>{
   const b=fs.readFileSync(store.file(a.url.slice(1)));if(sha(b)!==a.hash)fail(503,'ASSET_INTEGRITY');
   return {hash:a.hash,data:'data:'+a.mime+';base64,'+b.toString('base64')};
  });
  const draft={schema_version:d.schema_version,project:d.project_code,version:d.version,seq:d.spec_key.slice(-3),rev:'R'+d.rev,title:d.title,content};
  const readback=sha(JSON.stringify(store.content(d)));
  content.metadata=content.metadata?.filter(s=>!s.startsWith('SPEC_REVIEW_V1:'));
  return {draft,readback,annotations:store.all("SELECT * FROM annotations WHERE doc_id=? AND status='open' ORDER BY num",d.id).map(publicAnn)};
 });
}
export function resolveCode(store,code,ids,note,archive=true){
 if(store.getByCode)parseV3Code(code);else parseCode(code);
 return store.resolve({ids,resolution_note:note},{code,archive});
}
