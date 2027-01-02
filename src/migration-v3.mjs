import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const digest=b=>createHash('sha256').update(b).digest('hex');
const error=code=>{throw Object.assign(Error(code),{code});};
const all=(db,sql,...a)=>db.prepare(sql).all(...a);
const scalar=(db,sql)=>Object.values(db.prepare(sql).get())[0];
export function checkV3Integrity(db){
 if(JSON.stringify(all(db,'PRAGMA integrity_check').map(r=>r.integrity_check))!==JSON.stringify(['ok'])||all(db,'PRAGMA foreign_key_check').length)error('MIGRATION_INTEGRITY');
}
export function configureV3(db){
 db.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON; PRAGMA busy_timeout=5000;');
 if(scalar(db,'PRAGMA foreign_keys')!==1||scalar(db,'PRAGMA recursive_triggers')!==1)error('CONNECTION_PROTECTION');
}
export function installV3(db,{protections=true}={}){
 db.exec(fs.readFileSync(new URL('./schema-v3.sql',import.meta.url),'utf8'));
 if(protections)installV3Protections(db);
}
export function installV3Protections(db){
 db.exec("INSERT INTO baseline_heads(project_code,prd_id) SELECT project_code,id FROM prds WHERE doc_type='baseline' AND status='online';");
 db.exec(fs.readFileSync(new URL('./protections-v3.sql',import.meta.url),'utf8'));
}
export function verifyV3(db){
 if(scalar(db,'PRAGMA user_version')!==3)error('SCHEMA_VERSION');
 for(const table of ['prds','prd_revisions','source_links','source_closures','launch_waivers','legacy_sha_pending','migration_v3_rows'])if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))error('SCHEMA_SHAPE');
 for(const table of ['prds','prd_revisions'])if(all(db,`PRAGMA table_info(${table})`).some(c=>c.name==='full_code'))error('SCHEMA_REDUNDANCY');
 for(const name of ['prd_insert','prd_transition','revision_insert','annotation_update','waiver_insert','source_insert','closure_insert'])if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name=?").get(name))error('SCHEMA_PROTECTION');
 const expected=new DatabaseSync(':memory:');
 try{
  expected.exec('CREATE TABLE projects(project_code TEXT PRIMARY KEY) STRICT;');installV3(expected);
  const canonical=all(expected,"SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND name<>'projects' ORDER BY type,name");
  const names=new Set(canonical.map(r=>r.tbl_name));
  const actual=all(db,"SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").filter(r=>names.has(r.tbl_name));
  const normalize=rows=>JSON.stringify(rows.map(r=>({...r,sql:r.sql?.replace(/\s+/g,' ').trim()})));
  if(normalize(actual)!==normalize(canonical))error('SCHEMA_FINGERPRINT');
 }finally{expected.close();}
 checkV3Integrity(db);
}
function inventory(root){
 const rows=[];
 const walk=(dir,rel)=>{if(!fs.existsSync(dir))return;for(const entry of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
  const next=path.join(dir,entry.name),name=rel+'/'+entry.name;
  if(entry.isSymbolicLink())error('MIGRATION_LINK');
  if(entry.isDirectory())walk(next,name);else if(entry.isFile())rows.push([name,digest(fs.readFileSync(next))]);else error('MIGRATION_FILE');
 }};
 for(const dir of ['docs','assets','archives'])walk(path.join(root,dir),dir);
 return JSON.stringify(rows);
}
function content(root,rel){
 const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep))error('PATH_BOUNDARY');
 return JSON.parse(fs.readFileSync(file,'utf8'));
}
const snapshot=db=>JSON.stringify(['projects','prd_docs','annotations','archive_exports','preferences','project_profiles','project_versions'].filter(t=>db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(t)).map(t=>[t,all(db,'SELECT * FROM '+t+' ORDER BY 1')]));
// The caller must stop writers; this directory lock excludes simultaneous migration tools.
// Never restores over the source: recovery creates an independent database in a new directory.
export function migrateV3({db:filename,backup,baselineMap={},inject=()=>{}}){
 if(!filename||!backup)error('EXPLICIT_PATHS_REQUIRED');
 const file=fs.realpathSync(filename),root=path.dirname(file),target=path.resolve(backup);
 if(file===target)error('BACKUP_EXISTS_OR_SAME');
 const lock=path.join(root,'.migration-v3.lock');const fd=fs.openSync(lock,'wx',0o600);
 let db,writer;
 try{
  db=new DatabaseSync(file);configureV3(db);
  const version=scalar(db,'PRAGMA user_version');
  if(version===3){verifyV3(db);return {already_v3:true};}
  if(version!==2)error('UNKNOWN_SCHEMA');
  if(fs.existsSync(target))error('BACKUP_EXISTS_OR_SAME');
  writer=new DatabaseSync(file);configureV3(writer);writer.exec('BEGIN IMMEDIATE');
  checkV3Integrity(db);
  const before=snapshot(db),files=inventory(root),old=all(db,'SELECT * FROM prd_docs ORDER BY id');
  const preserved=JSON.parse(before).filter(([table])=>!['prd_docs','annotations','archive_exports'].includes(table));
  for(const row of all(db,'SELECT * FROM archive_exports'))for(const kind of ['json','md']){
   const absolute=path.resolve(root,row[kind+'_path']);
   if(!absolute.startsWith(root+path.sep)||digest(fs.readFileSync(absolute))!==row[kind+'_sha256'])error('ARCHIVE_INTEGRITY');
  }
  const high=all(db,'SELECT * FROM sqlite_sequence');
  db.prepare('VACUUM INTO ?').run(target);
  const backupHash=digest(fs.readFileSync(target)),probe=new DatabaseSync(target,{readOnly:true});
  try{checkV3Integrity(probe);if(scalar(probe,'PRAGMA user_version')!==2||snapshot(probe)!==before)error('BACKUP_MISMATCH');}finally{probe.close();}
  const groups=new Map();
  for(const row of old){
   const m=/^(.+)-(V[0-9]+\.[0-9]+\.[0-9]+)-([0-9]{3})$/.exec(row.spec_key);
   if(!m||m[1]!==row.project_code||m[2]!==row.version||m[3]==='000'||row.full_code!==row.spec_key+'@R'+row.rev||!Number.isSafeInteger(row.rev)||row.rev<1)error('MIGRATION_IDENTITY');
   const list=groups.get(row.spec_key)||[];list.push(row);groups.set(row.spec_key,list);
   content(root,row.doc_path);
  }
  const mappings=[],parents=[],revisions=[];
  for(const [key,rows] of groups){
   rows.sort((a,b)=>a.rev-b.rev);const latest=rows.at(-1),baseline=key.endsWith('-999'),info=baselineMap[key];
   if(new Set(rows.map(r=>r.rev)).size!==rows.length||rows.some(r=>!['pending_review','approved','launched'].includes(r.status))||rows.slice(0,-1).some(r=>r.status==='launched'&&latest.status!=='launched'))error('MIGRATION_STATUS_CONFLICT');
   const legacy=key==='EXAMPLE_C-V1.2.0-999'&&latest.rev===3;
   if(baseline&&!info&&!legacy)error('BASELINE_EVIDENCE_REQUIRED');
   const status=baseline?(info?.status||'online'):(latest.status==='launched'?'launched':'in_progress');
   if(baseline&&!['online','superseded'].includes(status))error('BASELINE_STATUS');
   if(latest.is_archived&&['online','in_progress'].includes(status))error('WRITABLE_ARCHIVE_CONFLICT');
   const parent={id:Math.min(...rows.map(r=>r.id)),project_code:latest.project_code,doc_type:baseline?'baseline':'iteration',version:latest.version,seq:baseline?null:key.slice(-3),status,code_sha:info?.code_sha||null,title:latest.title,summary:'',launched_at:null,created_at:rows.map(r=>r.imported_at).sort()[0]};
   parents.push(parent);
   for(const row of rows){
    const frozen=Number(row!==latest||!['online','in_progress'].includes(status)||!!row.is_archived);
    revisions.push({id:row.id,prd_id:parent.id,rev:row.rev,is_frozen:frozen,doc_path:row.doc_path,source_sha256:row.source_sha256,schema_version:row.schema_version,next_num:row.next_num,imported_at:row.imported_at});
    mappings.push({old_id:row.id,key,rev:row.rev,old_status:row.status,old_archived:row.is_archived,old_title:row.title,parent_id:parent.id,type:parent.doc_type,new_status:status,frozen,sha_pending:baseline&&!parent.code_sha,reason:baseline?'explicit baseline mapping':'latest revision determines parent; archive is not launch'});
   }
  }
  writer.exec('ROLLBACK');writer.close();writer=null;
  db.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
  try{
   if(snapshot(db)!==before||inventory(root)!==files)error('MIGRATION_DRIFT');
   db.exec('ALTER TABLE annotations RENAME TO annotations_v2; ALTER TABLE archive_exports RENAME TO archive_exports_v2; DROP INDEX ann_lookup;');
   installV3(db,{protections:false});
   const insert=(table,rows)=>{for(const row of rows){const keys=Object.keys(row);db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(()=>'?').join(',')})`).run(...keys.map(k=>row[k]));}};
   insert('prds',parents);insert('prd_revisions',revisions);
   for(const table of ['annotations','archive_exports'])insert(table,all(db,'SELECT * FROM '+table+'_v2 ORDER BY id').map(({doc_id,...row})=>({...row,revision_id:doc_id})));
   inject('copied');
   for(const row of old){
    for(const metadata of content(root,row.doc_path).metadata||[]){
     if(!metadata.startsWith('SPEC_SOURCE_V1:'))continue;
     const m=/^SPEC_SOURCE_V1:(.+@R[1-9][0-9]*):([1-9][0-9]*(?:,[1-9][0-9]*)*)$/.exec(metadata);
     if(!m)error('MIGRATION_SOURCE');
     const source=old.find(r=>r.full_code===m[1]),ids=m[2].split(',').map(Number);
     if(!source||source.project_code!==row.project_code||!source.spec_key.endsWith('-999')||new Set(ids).size!==ids.length)error('MIGRATION_SOURCE');
     for(const id of ids){if(!Number.isSafeInteger(id)||!db.prepare('SELECT 1 FROM annotations WHERE id=? AND revision_id=?').get(id,source.id)||source.spec_key===row.spec_key)error('MIGRATION_SOURCE');db.prepare('INSERT INTO source_links VALUES(?,?)').run(id,row.id);}
    }
   }
   for(const mapping of mappings)db.prepare('INSERT INTO migration_v3_rows VALUES(?,?)').run(mapping.old_id,JSON.stringify(mapping));
   for(const p of parents)if(p.doc_type==='baseline'&&!p.code_sha)db.prepare('INSERT INTO legacy_sha_pending(prd_id,old_revision_id,recorded_at) VALUES(?,?,?)').run(p.id,revisions.filter(r=>r.prd_id===p.id).at(-1).id,new Date().toISOString());
   for(const table of ['annotations','archive_exports']){
    const columns=all(db,`PRAGMA table_info(${table}_v2)`).map(c=>c.name);
    const translated=columns.map(c=>c==='doc_id'?'revision_id AS doc_id':c).join(',');
    const original=columns.join(',');
    if(all(db,`SELECT ${original} FROM ${table}_v2 EXCEPT SELECT ${translated} FROM ${table}`).length||all(db,`SELECT ${translated} FROM ${table} EXCEPT SELECT ${original} FROM ${table}_v2`).length)error('MIGRATION_COPY');
   }
   const revisionColumns=['id','rev','doc_path','source_sha256','schema_version','next_num','imported_at'].join(',');
   if(all(db,`SELECT ${revisionColumns} FROM prd_docs EXCEPT SELECT ${revisionColumns} FROM prd_revisions`).length||all(db,`SELECT ${revisionColumns} FROM prd_revisions EXCEPT SELECT ${revisionColumns} FROM prd_docs`).length)error('MIGRATION_REVISION_COPY');
   for(const [table,rows] of preserved)if(JSON.stringify(all(db,'SELECT * FROM '+table+' ORDER BY 1'))!==JSON.stringify(rows))error('MIGRATION_PRESERVED_TABLE');
   if(scalar(db,'SELECT count(*) FROM prd_revisions')!==old.length||scalar(db,'SELECT count(*) FROM prds')!==groups.size||inventory(root)!==files)error('MIGRATION_COPY');
   db.exec('DROP TABLE annotations_v2; DROP TABLE archive_exports_v2; DROP TABLE prd_docs;');
   for(const row of high){const table=row.name==='prd_docs'?'prd_revisions':row.name;if(['prd_revisions','annotations'].includes(table)){
    if(!db.prepare('UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name=?').run(row.seq,table).changes)db.prepare('INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)').run(table,row.seq);
   }}
   installV3Protections(db);db.exec('PRAGMA user_version=3');checkV3Integrity(db);inject('validated');db.exec('COMMIT');
  }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}finally{db.exec('PRAGMA foreign_keys=ON');}
  db.close();db=new DatabaseSync(file);configureV3(db);verifyV3(db);inject('reopened');
  return {version:3,backup_sha256:backupHash,backup_bytes:fs.statSync(target).size,projects:scalar(db,'SELECT count(*) FROM projects'),prds:parents.length,revisions:old.length,annotations:scalar(db,'SELECT count(*) FROM annotations'),archive_exports:scalar(db,'SELECT count(*) FROM archive_exports'),files_sha256:digest(files),mappings};
 }finally{if(writer){if(writer.isTransaction)writer.exec('ROLLBACK');writer.close();}db?.close();fs.closeSync(fd);fs.unlinkSync(lock);}
}
export function restoreV2({backup,sha256,destination}){
 if(!backup||!destination||!sha256||digest(fs.readFileSync(backup))!==sha256)error('BACKUP_HASH');
 if(fs.existsSync(destination))error('DESTINATION_EXISTS');
 const source=new DatabaseSync(backup,{readOnly:true});try{checkV3Integrity(source);if(scalar(source,'PRAGMA user_version')!==2)error('BACKUP_VERSION');}finally{source.close();}
 fs.mkdirSync(destination);const file=path.join(destination,'spec.db');fs.copyFileSync(backup,file,fs.constants.COPYFILE_EXCL);
 const db=new DatabaseSync(file,{readOnly:true});try{checkV3Integrity(db);if(digest(fs.readFileSync(file))!==sha256)error('RESTORE_HASH');}finally{db.close();}
 return file;
}
