import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from './identity.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const problem=code=>{throw new Error(code);};
export const docDDL=(table='prd_docs')=>`CREATE TABLE ${table}(
id INTEGER PRIMARY KEY AUTOINCREMENT, project_code TEXT NOT NULL REFERENCES projects,
version TEXT NOT NULL, title TEXT NOT NULL, imported_at TEXT NOT NULL,
status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','launched')),
is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0,1)),
doc_path TEXT NOT NULL UNIQUE, source_sha256 TEXT NOT NULL,
next_num INTEGER NOT NULL DEFAULT 1,
spec_key TEXT NOT NULL, rev INTEGER NOT NULL CHECK(rev BETWEEN 1 AND 9007199254740991),
full_code TEXT NOT NULL, schema_version TEXT NOT NULL DEFAULT 'v1.0',
CHECK(full_code=spec_key||'@R'||rev),
CHECK(spec_key=project_code||'-'||version||'-'||substr(spec_key,-3)
 AND substr(spec_key,-3) GLOB '[0-9][0-9][0-9]' AND substr(spec_key,-3)<>'000')) STRICT;`;
export const protections=`
CREATE UNIQUE INDEX ux_full_code ON prd_docs(full_code);
CREATE UNIQUE INDEX ux_key_rev ON prd_docs(spec_key,rev);
CREATE TRIGGER immutable_doc BEFORE UPDATE OF id,project_code,version,title,imported_at,doc_path,source_sha256,spec_key,rev,full_code,schema_version ON prd_docs BEGIN SELECT RAISE(ABORT,'IMMUTABLE_REVISION'); END;
CREATE TRIGGER immutable_delete BEFORE DELETE ON prd_docs BEGIN SELECT RAISE(ABORT,'IMMUTABLE_REVISION'); END;`;
const oldColumns=['id','project_code','version','title','imported_at','status','is_archived','doc_path','source_sha256','next_num'];
const children=['projects','annotations','archive_exports','preferences'];
const all=(db,sql,...args)=>db.prepare(sql).all(...args);
const scalar=(db,sql)=>Object.values(db.prepare(sql).get())[0];
function snapshots(db){return children.map(t=>JSON.stringify(all(db,'SELECT * FROM '+t+' ORDER BY 1')));}
function inventory(root){
 const list=[];
 for(const sub of ['docs','assets','archives']){
  const walk=dir=>{if(!fs.existsSync(dir))return;for(const entry of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   const file=path.join(dir,entry.name);if(entry.isSymbolicLink())problem('MIGRATION_LINK');
   if(entry.isDirectory())walk(file);else if(entry.isFile())list.push([path.relative(root,file),hash(fs.readFileSync(file))]);else problem('MIGRATION_FILE');
  }};walk(path.join(root,sub));
 }return JSON.stringify(list);
}
function check(db){
 if(scalar(db,'PRAGMA integrity_check')!=='ok'||all(db,'PRAGMA foreign_key_check').length)problem('MIGRATION_INTEGRITY');
 for(const t of ['annotations','archive_exports'])if(!all(db,'PRAGMA foreign_key_list('+t+')').some(r=>r.table==='prd_docs'&&r.from==='doc_id'))problem('MIGRATION_FK');
}
export function verifyV2(db){
 const cols=all(db,'PRAGMA table_info(prd_docs)').map(r=>r.name);
 if(JSON.stringify(cols)!==JSON.stringify([...oldColumns,'spec_key','rev','full_code','schema_version']))problem('SCHEMA_SHAPE');
 const indexes=all(db,'PRAGMA index_list(prd_docs)');
 for(const [name,keys] of [['ux_full_code',['full_code']],['ux_key_rev',['spec_key','rev']]]){
  if(!indexes.some(r=>r.name===name&&r.unique===1)||JSON.stringify(all(db,'PRAGMA index_info('+name+')').map(r=>r.name))!==JSON.stringify(keys))problem('SCHEMA_INDEX');
 }
 for(const idx of indexes)if(idx.unique&&JSON.stringify(all(db,'PRAGMA index_info('+idx.name+')').map(r=>r.name))===JSON.stringify(['project_code','version']))problem('SCHEMA_OLD_UNIQUE');
 if(!['immutable_doc','immutable_delete'].every(name=>db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name=?").get(name)))problem('SCHEMA_TRIGGER');
 check(db);
}
export function migrate(db,root,{mapPath=process.env.MIGRATION_MAP_PATH,inject=()=>{}}={}){
 const version=scalar(db,'PRAGMA user_version');
 if(version===2){verifyV2(db);return;}
 if(version!==0&&version!==1)problem('UNKNOWN_SCHEMA');
 if(version===0){
  if(all(db,"SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").length)problem('NONEMPTY_UNVERSIONED');
  db.exec('BEGIN IMMEDIATE');try{
   const legacy=fs.readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
   db.exec(legacy);
   verifyV2(db);db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}return;
 }
 if(JSON.stringify(all(db,'PRAGMA table_info(prd_docs)').map(r=>r.name))!==JSON.stringify(oldColumns))problem('LEGACY_SHAPE');
 if(all(db,"SELECT name FROM sqlite_schema WHERE type IN ('trigger','view')").length)problem('LEGACY_DEPENDENCY');
 const rows=all(db,'SELECT * FROM prd_docs ORDER BY id');
 const mapping=mapPath?JSON.parse(fs.readFileSync(mapPath,'utf8')):[];
 if(!Array.isArray(mapping)||mapping.length!==rows.length)problem('MIGRATION_MAPPING');
 const used=new Set(),mapped=rows.map(row=>{
  const m=mapping.find(x=>x.id===row.id&&x.project_code===row.project_code&&x.version===row.version&&x.source_sha256===row.source_sha256);
  if(!m||used.has(m.id))problem('MIGRATION_MAPPING');used.add(m.id);
  return {...row,...identity(row.project_code,row.version,m.seq,m.rev)};
 });
 const before=snapshots(db),files=inventory(root),high=Number(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='prd_docs'").get()?.seq||0);
 check(db);db.exec('PRAGMA foreign_keys=OFF');if(scalar(db,'PRAGMA foreign_keys')!==0)problem('MIGRATION_FK_OFF');
 try{
  db.exec('BEGIN IMMEDIATE');
  if(scalar(db,'PRAGMA user_version')!==1||JSON.stringify(all(db,'SELECT * FROM prd_docs ORDER BY id'))!==JSON.stringify(rows))problem('MIGRATION_DRIFT');
  db.exec(docDDL('prd_docs_new'));
  const cols=[...oldColumns,'spec_key','rev','full_code','schema_version'];
  const insert=db.prepare('INSERT INTO prd_docs_new('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')');
  for(const r of mapped)insert.run(...cols.map(k=>k==='schema_version'?'v1.0':r[k]));
  const old=oldColumns.join(',');
  if(all(db,'SELECT '+old+' FROM prd_docs EXCEPT SELECT '+old+' FROM prd_docs_new').length||all(db,'SELECT '+old+' FROM prd_docs_new EXCEPT SELECT '+old+' FROM prd_docs').length)problem('MIGRATION_COPY');
  inject('copied');
  db.exec('DROP TABLE prd_docs; ALTER TABLE prd_docs_new RENAME TO prd_docs;'+protections);
  db.prepare("UPDATE sqlite_sequence SET seq=? WHERE name='prd_docs'").run(Math.max(high,...rows.map(r=>r.id),0));
  if(JSON.stringify(snapshots(db))!==JSON.stringify(before)||inventory(root)!==files)problem('MIGRATION_CHANGED');
  verifyV2(db);inject('validated');db.exec('PRAGMA user_version=2; COMMIT');
 }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
 finally{db.exec('PRAGMA foreign_keys=ON');if(scalar(db,'PRAGMA foreign_keys')!==1)problem('MIGRATION_FK_ON');}
 check(db);
}