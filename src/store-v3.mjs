import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {configureV3,installV3,verifyV3} from './migration-v3.mjs';
import {fields,text,id,publicAnn,writeFile} from './store.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const now=()=>new Date().toISOString();
const fail=(status,code,extra={})=>{throw Object.assign(Error(code),{status,code,...extra});};
const nonempty=(s,max=4000)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
export function v3Identity(project,version,seq,rev){
 if(!/^[A-Z][A-Z0-9_-]{1,30}$/.test(project)||!/^V[0-9]+\.[0-9]+\.[0-9]+$/.test(version)||!(seq===null||seq==='baseline'||seq==='999'||/^(?!000)[0-9]{3}$/.test(seq))||!Number.isSafeInteger(rev)||rev<1)fail(400,'INVALID_IDENTITY');
 const baseline=seq===null||seq==='baseline'||seq==='999',key=`${project}-${version}-${baseline?'baseline':seq}`;
 return {project,version,seq:baseline?null:seq,rev,spec_key:key,full_code:key+'@R'+rev};
}
export function parseV3Code(code){
 const m=typeof code==='string'&&/^(.+)-(V[0-9]+\.[0-9]+\.[0-9]+)-(baseline|[0-9]{3})@R([1-9][0-9]*)$/.exec(code);
 if(!m)fail(400,'INVALID_IDENTITY');return v3Identity(m[1],m[2],m[3],Number(m[4]));
}
const rowSQL=`SELECT r.*,p.project_code,p.doc_type,p.version,p.seq,p.status,p.code_sha,p.title,p.summary,p.launched_at,p.created_at,
 p.id prd_id,r.id revision_id,p.version system_version,
 p.project_code||'-'||p.version||'-'||COALESCE(p.seq,'baseline') spec_key,
 p.project_code||'-'||p.version||'-'||COALESCE(p.seq,'baseline')||'@R'||r.rev full_code,
 (SELECT count(*) FROM annotations a WHERE a.revision_id=r.id AND a.status='open') open_count,
 EXISTS(SELECT 1 FROM legacy_sha_pending l WHERE l.prd_id=p.id AND l.filled_at IS NULL) sha_pending,
 EXISTS(SELECT 1 FROM archive_exports e WHERE e.revision_id=r.id) is_archived
 FROM prd_revisions r JOIN prds p ON p.id=r.prd_id`;
const publicRow=row=>{const {doc_path,code_sha,next_num,is_frozen,...safe}=row;return {...safe,sha_pending:!!row.sha_pending,is_archived:!!row.is_archived,can_annotate:!is_frozen&&!row.is_archived&&['online','in_progress'].includes(row.status)};};
export class V3Store{
 constructor(root){
  this.root=path.resolve(root);fs.mkdirSync(this.root,{recursive:true});
  this.db=new DatabaseSync(path.join(this.root,'spec.db'));
  try{
   configureV3(this.db);const version=this.get('PRAGMA user_version').user_version;
   if(version===2)fail(503,'MIGRATION_V3_REQUIRED');
   if(version===0){
    if(this.all("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").length)fail(503,'NONEMPTY_UNVERSIONED');
    this.tx(()=>{
     this.db.exec('CREATE TABLE projects(project_code TEXT PRIMARY KEY,name TEXT NOT NULL) STRICT; CREATE TABLE preferences(owner_sub TEXT PRIMARY KEY,collapsed INTEGER NOT NULL CHECK(collapsed IN (0,1)),drawer_width INTEGER CHECK(drawer_width BETWEEN 410 AND 10000)) STRICT; CREATE TABLE project_profiles(project_code TEXT PRIMARY KEY REFERENCES projects,subtitle TEXT NOT NULL) STRICT; CREATE TABLE project_versions(project_code TEXT NOT NULL REFERENCES projects,version TEXT NOT NULL,title TEXT NOT NULL,summary TEXT NOT NULL,PRIMARY KEY(project_code,version)) STRICT;');
     installV3(this.db);this.db.exec('PRAGMA user_version=3');
     for(const [code,name,subtitle] of [['EXAMPLE_C','Example release','An example release summary.'],['EXAMPLE_A','Example release','An example release summary.'],['EXAMPLE_B','Example release','An example release summary.']]){this.run('INSERT INTO projects VALUES(?,?)',code,name);this.run('INSERT INTO project_profiles VALUES(?,?)',code,subtitle);}
    });
   }
   verifyV3(this.db);
   if(this.get('PRAGMA journal_mode=WAL').journal_mode!=='wal')fail(503,'WAL_REQUIRED');
   this.db.exec('PRAGMA synchronous=FULL');
   for(const dir of ['docs','assets','archives','quarantine'])fs.mkdirSync(this.file(dir),{recursive:true});
  }catch(e){this.db.close();throw e;}
 }
 get(sql,...a){return this.db.prepare(sql).get(...a);}
 all(sql,...a){return this.db.prepare(sql).all(...a);}
 run(sql,...a){return this.db.prepare(sql).run(...a);}
 tx(fn){let started=false;try{this.db.exec('BEGIN IMMEDIATE');started=true;const value=fn();this.db.exec('COMMIT');return value;}catch(e){if(started&&this.db.isTransaction)this.db.exec('ROLLBACK');if(/busy|locked/i.test(e.message))fail(503,'BUSY');if(!e.status&&/^[A-Z][A-Z0-9_]+$/.test(e.message))fail(409,e.message);throw e;}}
 file(rel){const file=path.resolve(this.root,rel);if(!file.startsWith(this.root+path.sep))fail(400,'PATH_BOUNDARY');return file;}
 content(row){return JSON.parse(fs.readFileSync(this.file(row.doc_path),'utf8'));}
 doc(id){if(!Number.isSafeInteger(Number(id))||Number(id)<1)fail(400,'INVALID_ID');const row=this.get(rowSQL+' WHERE r.id=?',Number(id));if(!row)fail(404,'NOT_FOUND');return row;}
 getByCode(code){const key=parseV3Code(code),row=this.get(rowSQL+' WHERE p.project_code=? AND p.version=? AND p.seq IS ? AND r.rev=?',key.project,key.version,key.seq,key.rev);if(!row)fail(404,'NOT_FOUND');return row;}
 listDocs(filters={}){
  const clauses=[],values=[];
  for(const [key,column] of [['project','p.project_code'],['version','p.version'],['status','p.status']])if(filters[key]!==undefined){clauses.push(column+'=?');values.push(filters[key]);}
  if(filters.all!==true&&filters.all!=='1')clauses.push('r.rev=(SELECT max(rev) FROM prd_revisions WHERE prd_id=p.id)');
  return this.all(rowSQL+(clauses.length?' WHERE '+clauses.join(' AND '):'')+' ORDER BY r.id DESC',...values).map(publicRow);
 }
 annotations(revisionId){return this.all('SELECT a.*,c.target_revision_id closed_by_revision_id FROM annotations a LEFT JOIN source_closures c ON c.annotation_id=a.id WHERE a.revision_id=? ORDER BY a.num',revisionId).map(({owner_sub,...a})=>({...a,anchor_json:JSON.parse(a.anchor_json)}));}
 detail(id){const row=this.doc(id);return {...publicRow(row),content:this.content(row),annotations:this.annotations(row.id),destinations:this.all('SELECT DISTINCT l.target_revision_id FROM source_links l JOIN annotations a ON a.id=l.annotation_id WHERE a.revision_id=?',row.id).map(r=>({destination:this.doc(r.target_revision_id).full_code,ids:this.all('SELECT l.annotation_id id FROM source_links l JOIN annotations a ON a.id=l.annotation_id WHERE a.revision_id=? AND l.target_revision_id=? ORDER BY l.annotation_id',row.id,r.target_revision_id).map(a=>a.id)}))};}
 registerProject({code,name,subtitle}){
  if(!/^[A-Z][A-Z0-9_-]{1,30}$/.test(code)||!nonempty(name,200)||!nonempty(subtitle,500)||/^(?:V[0-9]+\.[0-9]+\.[0-9]+|当前版本|版本提示)$/i.test(subtitle.trim()))fail(422,'INVALID_PROJECT');
  return this.tx(()=>{if(this.get('SELECT 1 FROM projects WHERE project_code=?',code))fail(409,'PROJECT_EXISTS');this.run('INSERT INTO projects VALUES(?,?)',code,name);this.run('INSERT INTO project_profiles VALUES(?,?)',code,subtitle);return {project_code:code,name,subtitle};});
 }
 fillLegacySha(prdId,codeSha,proofRef){
  if(!/^[0-9a-fA-F]{7,40}$/.test(codeSha)||!nonempty(proofRef,2000))fail(422,'INVALID_SHA_PROOF');
  return this.tx(()=>{if(!this.run('UPDATE legacy_sha_pending SET filled_sha=?,filled_at=?,proof_ref=? WHERE prd_id=? AND filled_at IS NULL',codeSha,now(),proofRef,id(prdId)).changes)fail(409,'LEGACY_SHA_NOT_PENDING');return {prd_id:prdId,filled:true};});
 }
 publish(draft,{expected_rev,incorporated_ids=[]}={}){
  const rev=typeof draft.rev==='string'&&/^R[1-9][0-9]*$/.test(draft.rev)?Number(draft.rev.slice(1)):draft.rev;
  const key=v3Identity(draft.project_code??draft.project,draft.system_version??draft.version,draft.doc_type==='baseline'?null:draft.seq,rev);
  if((draft.project_code&&draft.project&&draft.project_code!==draft.project)||(draft.system_version&&draft.version&&draft.system_version!==draft.version)||!['baseline','iteration'].includes(draft.doc_type)||((draft.doc_type==='baseline')!==(key.seq===null))||!nonempty(draft.title,1000))fail(422,'INVALID_DRAFT');
  if(draft.doc_type==='baseline'&&!/^[0-9a-fA-F]{7,40}$/.test(draft.code_sha||''))fail(422,'BASELINE_SHA_REQUIRED');
  if(!Array.isArray(incorporated_ids)||new Set(incorporated_ids).size!==incorporated_ids.length||incorporated_ids.some(id=>!Number.isSafeInteger(id)||id<1))fail(422,'INVALID_IDS');
  const bytes=JSON.stringify(draft.content);if(!bytes||!Array.isArray(draft.content?.blocks)||!Array.isArray(draft.content?.assets))fail(422,'INVALID_CONTENT');
  for(const asset of draft.content.assets){if(!/^[a-f0-9]{64}$/.test(asset.hash)||!nonempty(asset.url))fail(422,'INVALID_ASSET');const file=this.file(asset.url.replace(/^\//,''));if(!fs.existsSync(file)||!fs.statSync(file).size||hash(fs.readFileSync(file))!==asset.hash)fail(422,'INVALID_ASSET');}
  let orphan;
  try{return this.tx(()=>{
   if(!this.get('SELECT 1 FROM projects WHERE project_code=?',key.project))fail(422,'PROJECT_NOT_REGISTERED');
   let p=this.get('SELECT * FROM prds WHERE project_code=? AND version=? AND seq IS ?',key.project,key.version,key.seq);
   const latest=p?this.get('SELECT * FROM prd_revisions WHERE prd_id=? ORDER BY rev DESC LIMIT 1',p.id):null;
   if(latest?(expected_rev!==latest.rev||rev!==latest.rev+1):(expected_rev!==undefined||rev!==1))fail(409,'REV_CONFLICT',{current_rev:latest?.rev??null});
   if(p&&(!['online','in_progress'].includes(p.status)||(draft.doc_type==='baseline'&&p.code_sha!==draft.code_sha)))fail(409,'FROZEN_REVISION');
   const inherited=latest?this.all('SELECT annotation_id FROM source_links WHERE target_revision_id=?',latest.id).map(r=>r.annotation_id):[];
   const linked=[];
   for(const metadata of draft.content.metadata||[]){
    if(!metadata.startsWith('SPEC_SOURCE_V1:'))continue;
    const m=/^SPEC_SOURCE_V1:(.+@R[1-9][0-9]*):([1-9][0-9]*(?:,[1-9][0-9]*)*)$/.exec(metadata);if(!m)fail(422,'INVALID_SOURCE');
    const source=this.getByCode(m[1]),ids=m[2].split(',').map(Number);
    // An online replacement may carry its existing provenance across later revisions.
    const inheritedBaselineSource=source.status==='superseded'&&draft.doc_type==='baseline'&&p?.doc_type==='baseline'&&p.status==='online'&&ids.every(id=>inherited.includes(id));
    if(source.project_code!==key.project||source.doc_type!=='baseline'||!(source.status==='online'||inheritedBaselineSource)||source.prd_id===p?.id||new Set(ids).size!==ids.length)fail(422,'INVALID_SOURCE');
    for(const id of ids){if(!Number.isSafeInteger(id)||!this.get('SELECT 1 FROM annotations WHERE id=? AND revision_id=?',id,source.id)||linked.includes(id))fail(422,'INVALID_SOURCE_NOTE');linked.push(id);}
   }
   if(inherited.some(id=>!linked.includes(id)))fail(422,'SOURCE_INHERITANCE_REQUIRED');
   for(const id of incorporated_ids){if(!latest||!this.get("SELECT 1 FROM annotations WHERE id=? AND revision_id=? AND status='open'",id,latest.id))fail(409,'REVIEW_NOTE_CONFLICT');this.run("UPDATE annotations SET status='resolved',resolution_note=?,resolved_at=? WHERE id=?",'已纳入 R'+rev,now(),id);}
   const oldBaselines=draft.doc_type==='baseline'?this.all("SELECT id FROM prds WHERE project_code=? AND doc_type='baseline' AND status='online'",key.project):[];
   if(!p){const id=this.run('INSERT INTO prds(project_code,doc_type,version,seq,status,code_sha,title,summary,created_at) VALUES(?,?,?,?,?,?,?,?,?)',key.project,draft.doc_type,key.version,key.seq,draft.doc_type==='baseline'?'online':'in_progress',draft.code_sha??null,draft.title,draft.summary||'',now()).lastInsertRowid;p=this.get('SELECT * FROM prds WHERE id=?',id);}
   const rel='docs/'+randomUUID()+'.json',file=this.file(rel);orphan=rel;writeFile(file,bytes);if(hash(fs.readFileSync(file))!==hash(bytes))fail(503,'DOCUMENT_INTEGRITY');
   const id=Number(this.run('INSERT INTO prd_revisions(prd_id,rev,doc_path,source_sha256,schema_version,imported_at) VALUES(?,?,?,?,?,?)',p.id,rev,rel,draft.source_sha256||hash(bytes),draft.schema_version||'v2.0',now()).lastInsertRowid);
   for(const annotation of linked)this.run('INSERT INTO source_links VALUES(?,?)',annotation,id);
   if(draft.doc_type==='baseline'){
    for(const old of oldBaselines)if(old.id!==p.id)this.run('UPDATE prd_revisions SET is_frozen=1 WHERE prd_id=? AND is_frozen=0',old.id);
    for(const annotation of linked)if(!this.get('SELECT 1 FROM source_closures WHERE annotation_id=?',annotation)&&this.get("SELECT 1 FROM source_links l JOIN prd_revisions r ON r.id=l.target_revision_id JOIN prds p ON p.id=r.prd_id WHERE l.annotation_id=? AND p.doc_type='iteration' AND p.status='launched'",annotation))this.run('INSERT INTO source_closures VALUES(?,?,?,?)',annotation,id,now(),'controlled-publisher');
   }
   this.run('UPDATE prds SET title=?,summary=? WHERE id=?',draft.title,draft.summary||'',p.id);
   return {id,revision_id:id,prd_id:p.id,...key};
  });}catch(e){if(orphan&&fs.existsSync(this.file(orphan)))fs.renameSync(this.file(orphan),this.file('quarantine/'+randomUUID()+'.json'));throw e;}
 }
 launch(key,{waiver_reason}={},actor){
  if(!nonempty(actor,500))fail(403,'ACTOR_REQUIRED');
  if(waiver_reason!==undefined&&!nonempty(waiver_reason))fail(422,'INVALID_WAIVER');
  return this.tx(()=>{
   const m=/^(.+)-(V[0-9]+\.[0-9]+\.[0-9]+)-([0-9]{3})$/.exec(key);if(!m)fail(400,'INVALID_IDENTITY');
   const ident=v3Identity(m[1],m[2],m[3],1);if(ident.seq===null)fail(422,'INVALID_STATUS');
   const p=this.get('SELECT * FROM prds WHERE project_code=? AND version=? AND seq=?',ident.project,ident.version,ident.seq);if(!p)fail(404,'NOT_FOUND');if(p.status!=='in_progress')fail(409,'INVALID_STATUS');
   const r=this.get('SELECT * FROM prd_revisions WHERE prd_id=? ORDER BY rev DESC LIMIT 1',p.id);if(!r)fail(409,'NO_REVISION');
   const notes=this.all("SELECT id,chapter,quote,comment,anchor_json FROM annotations WHERE revision_id=? AND status='open' ORDER BY id",r.id);
   if(notes.length&&!waiver_reason)fail(409,'OPEN_NOTES_ON_LAUNCH',{notes});
   if(waiver_reason){if(!notes.length)fail(422,'INVALID_WAIVER');this.run('INSERT INTO launch_waivers VALUES(?,?,?,?,?,?)',p.id,r.id,actor,now(),waiver_reason.trim(),JSON.stringify(notes.map(n=>n.id)));}
   else this.run("UPDATE prds SET status='launched' WHERE id=?",p.id);
   return {prd_id:p.id,revision_id:r.id,status:'launched',waived:!!waiver_reason};
  });
 }
 add(revisionId,b,owner){
  fields(b,['chapter','quote','comment','kind','anchor_json']);text(b.chapter,500);text(b.comment);
  if(typeof b.quote!=='string'||b.quote.length>10000)fail(400,'INVALID_QUOTE');
  return this.tx(()=>{
   const d=this.doc(id(revisionId)),c=this.content(d),a=b.anchor_json;
   fields(a,b.kind==='text'?['block','start','end']:['block','hash','x','y','w','h']);
   const block=c.blocks.find(x=>x.id===a.block);if(!block)fail(400,'INVALID_ANCHOR');
   if(b.kind==='text'){
    if(!Number.isInteger(a.start)||!Number.isInteger(a.end)||a.start<0||a.end<=a.start||a.end>block.text.length||block.text.slice(a.start,a.end)!==b.quote)fail(400,'INVALID_ANCHOR');
   }else if(b.kind==='image'){
    if(!['x','y'].every(k=>Number.isFinite(a[k])&&a[k]>=0&&a[k]<=1)||!c.assets.some(x=>x.hash===a.hash)||!(block.images?.includes(a.hash)||c.sections?.some(s=>s.cards?.some(card=>card.block===block.id)&&s.tabs?.some(tab=>tab.hash===a.hash))))fail(400,'INVALID_ANCHOR');
    if((a.w!==undefined||a.h!==undefined)&&(!['w','h'].every(k=>Number.isFinite(a[k])&&a[k]>0&&a[k]<=1)||a.x+a.w>1||a.y+a.h>1))fail(400,'INVALID_ANCHOR');
   }else fail(400,'INVALID_KIND');
   const r=this.run('INSERT INTO annotations(revision_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(?,?,?,?,?,?,?,?,?)',d.id,d.next_num,b.chapter,b.quote,b.comment,b.kind,JSON.stringify(a),owner,now());
   this.run('UPDATE prd_revisions SET next_num=next_num+1 WHERE id=?',d.id);return publicAnn(this.get('SELECT * FROM annotations WHERE id=?',r.lastInsertRowid));
  });
 }
 edit(annotationId,b,owner,remove=false){return this.tx(()=>{
  const a=this.get('SELECT * FROM annotations WHERE id=?',id(annotationId));if(!a)fail(404,'NOT_FOUND');if(a.owner_sub!==owner)fail(403,'NOT_OWNER');if(a.status!=='open')fail(409,'NOT_OPEN');
  if(remove){this.run('DELETE FROM annotations WHERE id=?',a.id);return null;}
  fields(b,['comment']);this.run('UPDATE annotations SET comment=? WHERE id=?',text(b.comment),a.id);return publicAnn(this.get('SELECT * FROM annotations WHERE id=?',a.id));
 });}
 resolve(b,{code,archive=true}={}){
  fields(b,['ids','resolution_note']);text(b.resolution_note);if(typeof archive!=='boolean'||!Array.isArray(b.ids)||b.ids.length<1||b.ids.length>100||new Set(b.ids).size!==b.ids.length||b.ids.some(n=>!Number.isSafeInteger(n)||n<1))fail(400,'INVALID_IDS');
  return this.tx(()=>{
   const expected=code===undefined?null:this.getByCode(code),rows=b.ids.map(n=>this.get('SELECT * FROM annotations WHERE id=?',n));
   if(rows.some(r=>!r)||new Set(rows.map(r=>r.revision_id)).size!==1||expected&&rows.some(r=>r.revision_id!==expected.id))fail(409,'BATCH_CONFLICT');
   const d=this.doc(rows[0].revision_id);let updated=0;
   for(const row of rows){if(row.status==='open'){this.run("UPDATE annotations SET status='resolved',resolution_note=?,resolved_at=? WHERE id=?",b.resolution_note,now(),row.id);updated++;}else if(!['resolved','archived'].includes(row.status)||row.resolution_note!==b.resolution_note)fail(409,'RESOLUTION_CONFLICT');}
   const result={id:d.id,updated,unchanged:rows.length-updated};
   if(archive&&!this.get("SELECT count(*) n FROM annotations WHERE revision_id=? AND status='open'",d.id).n)result.archive=this.archiveLocked(d.id);
   return {...result,archived:!!result.archive};
  });
 }
 archive(revisionId,requireClosed=false){return this.tx(()=>this.archiveLocked(id(revisionId),requireClosed));}
 archiveLocked(revisionId,requireClosed=false){
  const existing=this.get('SELECT * FROM archive_exports WHERE revision_id=?',revisionId);if(existing){this.exportBytes(existing,'json');this.exportBytes(existing,'md');return existing;}
  const d=this.doc(revisionId);if(d.is_frozen)fail(409,'FROZEN_REVISION');
  if(requireClosed&&d.open_count)fail(409,'OPEN_REMAINING');
  const snapshot={doc:publicRow(d),annotations:this.annotations(d.id)},json=JSON.stringify(snapshot,null,2);
  const md='# PRD archive\n\n'+snapshot.annotations.flatMap(a=>[a.num,a.chapter,a.quote,a.comment,a.status,a.resolution_note||'']).map(s=>'    '+String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r?\n/g,'\n    ')).join('\n\n');
  const rel='archives/'+d.id+'-'+randomUUID();fs.mkdirSync(this.file(rel));writeFile(this.file(rel+'/annotations.json'),json);writeFile(this.file(rel+'/annotations.md'),md);
  this.run("UPDATE annotations SET status='archived' WHERE revision_id=?",d.id);
  this.run('INSERT INTO archive_exports(revision_id,json_path,md_path,json_sha256,md_sha256,sync_path,created_at) VALUES(?,?,?,?,?,?,?)',d.id,rel+'/annotations.json',rel+'/annotations.md',hash(json),hash(md),rel,now());
  this.run('UPDATE prd_revisions SET is_frozen=1 WHERE id=?',d.id);return this.get('SELECT * FROM archive_exports WHERE revision_id=?',d.id);
 }
 exportBytes(row,format){try{const kind=format==='md'?'md':'json',bytes=fs.readFileSync(this.file(row[kind+'_path']));if(hash(bytes)!==row[kind+'_sha256'])fail(503,'ARCHIVE_INTEGRITY');return bytes;}catch{fail(503,'ARCHIVE_INTEGRITY');}}
 close(){this.db.close();}
}
