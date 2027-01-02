import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {migrateV3,restoreV2} from '../src/migration-v3.mjs';
import {V3Store} from '../src/store-v3.mjs';
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mock-v3-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'docs'));const file=path.join(root,'spec.db'),db=new DatabaseSync(file);
 db.exec(fs.readFileSync(new URL('../src/schema.sql',import.meta.url),'utf8'));
 db.exec("PRAGMA journal_mode=WAL; INSERT INTO projects VALUES('MOCK','Synthetic');");
 const insert=db.prepare('INSERT INTO prd_docs(project_code,version,title,imported_at,doc_path,source_sha256,spec_key,rev,full_code) VALUES(?,?,?,?,?,?,?,?,?)');
 for(let rev=1;rev<=3;rev++){
  fs.writeFileSync(path.join(root,'docs',rev+'.json'),JSON.stringify({blocks:[],assets:[],metadata:[]}));
  insert.run('MOCK','V1.2.0','Synthetic','2027-01-02T00:00:00Z','docs/'+rev+'.json','mock-source-'+rev,'MOCK-V1.2.0-001',rev,'MOCK-V1.2.0-001@R'+rev);
 }
 db.exec("INSERT INTO annotations(doc_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(1,1,'mock','mock','mock','text','{\"x\":0.25}','mock-owner','2027-01-02');");
 db.close();return {root,file};
}
test('disk backup, transactional failures, restore and re-migration conserve rows',t=>{
 const {root,file}=fixture(t);
 for(const phase of ['copied','validated']){
  const backup=path.join(root,phase+'.sqlite');
  assert.throws(()=>migrateV3({db:file,backup,inject:p=>{if(p===phase)throw Error('mock-injected');}}),/mock-injected/);
  const db=new DatabaseSync(file);assert.equal(db.prepare('PRAGMA user_version').get().user_version,2);
  assert.equal(db.prepare('SELECT count(*) n FROM prd_docs').get().n,3);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name='prds'").get().n,0);db.close();
 }
 const backup=path.join(root,'snapshot.sqlite'),receipt=migrateV3({db:file,backup});
 assert.equal(receipt.revisions,3);assert.equal(receipt.prds,1);assert.equal(receipt.annotations,1);
 const db=new DatabaseSync(file);
 assert.deepEqual(db.prepare('SELECT source_sha256 FROM prd_revisions ORDER BY id').all().map(r=>r.source_sha256),['mock-source-1','mock-source-2','mock-source-3']);
 assert.deepEqual(db.prepare('SELECT is_frozen FROM prd_revisions ORDER BY id').all().map(r=>r.is_frozen),[1,1,0]);
 assert.equal(db.prepare('SELECT anchor_json FROM annotations').get().anchor_json,'{"x":0.25}');db.close();
 const digest=hash(file);assert.deepEqual(migrateV3({db:file,backup:path.join(root,'unused.sqlite')}),{already_v3:true});assert.equal(hash(file),digest);
 assert.throws(()=>restoreV2({backup,sha256:'invalid',destination:path.join(root,'bad')}),/BACKUP_HASH/);
 const restored=restoreV2({backup,sha256:receipt.backup_sha256,destination:path.join(root,'restored')});
 fs.cpSync(path.join(root,'docs'),path.join(root,'restored','docs'),{recursive:true});
 const again=migrateV3({db:restored,backup:path.join(root,'restored','snapshot.sqlite')});
 assert.deepEqual(again.mappings,receipt.mappings);assert.equal(again.files_sha256,receipt.files_sha256);
});
test('post-commit injected failure preserves valid candidate and verified recovery snapshot',t=>{
 const {root,file}=fixture(t),backup=path.join(root,'snapshot.sqlite');
 assert.throws(()=>migrateV3({db:file,backup,inject:p=>{if(p==='reopened')throw Error('mock-reopen');}}),/mock-reopen/);
 const db=new DatabaseSync(file);assert.equal(db.prepare('PRAGMA user_version').get().user_version,3);db.close();
 const restored=restoreV2({backup,sha256:hash(backup),destination:path.join(root,'restore')});
 const old=new DatabaseSync(restored);assert.equal(old.prepare('PRAGMA user_version').get().user_version,2);old.close();
});
test('multiple sources, archive bytes, profiles and sequence high-water survive restore and re-migration',t=>{
 const {root,file}=fixture(t),db=new DatabaseSync(file);
 db.exec("CREATE TABLE project_profiles(project_code TEXT PRIMARY KEY REFERENCES projects,subtitle TEXT NOT NULL) STRICT; INSERT INTO project_profiles VALUES('MOCK','Synthetic custom profile');");
 const insert=db.prepare('INSERT INTO prd_docs(project_code,version,title,imported_at,doc_path,source_sha256,spec_key,rev,full_code) VALUES(?,?,?,?,?,?,?,?,?)');
 for(const version of ['V1.0.0','V1.1.0']){
  const rel='docs/'+version+'.json';fs.writeFileSync(path.join(root,rel),JSON.stringify({blocks:[],assets:[],metadata:[]}));
  const id=insert.run('MOCK',version,'Synthetic baseline','2027-01-02',rel,'mock-'+version,'MOCK-'+version+'-999',1,'MOCK-'+version+'-999@R1').lastInsertRowid;
  db.prepare("INSERT INTO annotations(doc_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(?,1,'mock','mock','mock','text','{}','mock-owner','2027-01-02')").run(id);
 }
 fs.writeFileSync(path.join(root,'docs','3.json'),JSON.stringify({blocks:[],assets:[],metadata:['SPEC_SOURCE_V1:MOCK-V1.0.0-999@R1:2','SPEC_SOURCE_V1:MOCK-V1.1.0-999@R1:3']}));
 fs.mkdirSync(path.join(root,'archives'));fs.writeFileSync(path.join(root,'archives','mock.json'),'synthetic json');fs.writeFileSync(path.join(root,'archives','mock.md'),'synthetic markdown');
 db.prepare('INSERT INTO archive_exports VALUES(1,1,?,?,?,?,?,?)').run('archives/mock.json','archives/mock.md',hash(path.join(root,'archives','mock.json')),hash(path.join(root,'archives','mock.md')),'archives','2027-01-02');
 db.exec("UPDATE prd_docs SET is_archived=1 WHERE id=1; UPDATE sqlite_sequence SET seq=1000 WHERE name IN ('prd_docs','annotations')");db.close();
 const baselineMap={'MOCK-V1.0.0-999':{status:'superseded',code_sha:'abcdef0'},'MOCK-V1.1.0-999':{status:'online',code_sha:'abcdef1'}};
 const backup=path.join(root,'snapshot.sqlite'),receipt=migrateV3({db:file,backup,baselineMap});
 assert.equal(receipt.revisions,5);assert.equal(receipt.archive_exports,1);
 const store=new V3Store(root);assert.equal(store.get('SELECT count(*) n FROM source_links').n,2);
 assert.equal(store.get("SELECT seq FROM sqlite_sequence WHERE name='prd_revisions'").seq,1000);
 assert.equal(store.get("SELECT seq FROM sqlite_sequence WHERE name='annotations'").seq,1000);
 assert.equal(store.get('SELECT subtitle FROM project_profiles').subtitle,'Synthetic custom profile');
 assert.throws(()=>store.run("UPDATE archive_exports SET json_sha256='mock'"),/IMMUTABLE_AUDIT/);store.close();
 const destination=path.join(root,'restored'),restored=restoreV2({backup,sha256:receipt.backup_sha256,destination});
 for(const dir of ['docs','archives'])fs.cpSync(path.join(root,dir),path.join(destination,dir),{recursive:true});
 const again=migrateV3({db:restored,backup:path.join(destination,'backup.sqlite'),baselineMap});
 assert.deepEqual(again.mappings,receipt.mappings);assert.equal(again.files_sha256,receipt.files_sha256);
 console.log('V3_MULTI_RECEIPT='+JSON.stringify({backup_sha256:receipt.backup_sha256,files_sha256:receipt.files_sha256,projects:receipt.projects,prds:receipt.prds,revisions:receipt.revisions,annotations:receipt.annotations,archive_exports:receipt.archive_exports,source_links:2,restored_equal:true}));
});
test('legacy missing SHA can only be filled once through immutable evidence audit',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mock-legacy-v3-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.mkdirSync(path.join(root,'docs'));fs.writeFileSync(path.join(root,'docs','mock.json'),JSON.stringify({blocks:[],assets:[]}));
 const file=path.join(root,'spec.db'),db=new DatabaseSync(file);db.exec(fs.readFileSync(new URL('../src/schema.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO projects VALUES('EXAMPLE_C','Synthetic'); INSERT INTO prd_docs(project_code,version,title,imported_at,doc_path,source_sha256,spec_key,rev,full_code) VALUES('EXAMPLE_C','V1.2.0','Synthetic','2027-01-02','docs/mock.json','mock-source','EXAMPLE_C-V1.2.0-999',3,'EXAMPLE_C-V1.2.0-999@R3');");db.close();
 migrateV3({db:file,backup:path.join(root,'snapshot.sqlite')});const s=new V3Store(root);
 try{
  assert.equal(s.doc(1).sha_pending,1);assert.throws(()=>s.run("UPDATE prds SET code_sha='abcdef0' WHERE id=1"),/IMMUTABLE_SHA/);
  s.fillLegacySha(1,'abcdef0','Synthetic authorized release proof');assert.equal(s.doc(1).code_sha,'abcdef0');
  assert.throws(()=>s.fillLegacySha(1,'abcdef1','Synthetic second proof'),/LEGACY_SHA_NOT_PENDING/);
  assert.throws(()=>s.run('DELETE FROM legacy_sha_pending'),/IMMUTABLE_AUDIT/);
  assert.throws(()=>s.run("UPDATE legacy_sha_pending SET proof_ref='changed'"),/IMMUTABLE_AUDIT/);
 }finally{s.close();}
});
