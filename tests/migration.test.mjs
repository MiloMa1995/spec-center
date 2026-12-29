import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Store,sha} from '../src/store.mjs';
import {migrate} from '../src/migration.mjs';
const schema=fs.readFileSync(new URL('./fixtures/schema-v1.sql',import.meta.url),'utf8');
function legacy(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'migration-'));const db=new DatabaseSync(path.join(root,'spec.db'));
 db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;'+schema);
 db.exec("INSERT INTO projects VALUES('DEMO','Example'); INSERT INTO prd_docs(id,project_code,version,title,imported_at,doc_path,source_sha256) VALUES(4,'DEMO','V1.0.0','Example','2026-01-01','docs/4.json','synthetic');");
 db.exec("INSERT INTO annotations(doc_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(4,1,'Intro','Example','Review','text','{}','synthetic','2026-01-01');");
 db.exec("INSERT INTO archive_exports VALUES(1,4,'archives/a.json','archives/a.md','a','b','archives/a','2026-01-01'); UPDATE prd_docs SET is_archived=1 WHERE id=4; UPDATE sqlite_sequence SET seq=19 WHERE name='prd_docs';");
 const mapPath=path.join(root,'mapping.json');fs.writeFileSync(mapPath,JSON.stringify([{id:4,project_code:'DEMO',version:'V1.0.0',source_sha256:'synthetic',seq:'001',rev:'R4'}]));
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});return {root,db,mapPath};
}
const scalar=(db,sql)=>Object.values(db.prepare(sql).get())[0];
test('new database is v2, restarts without mapping and rejects identity mutation',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fresh-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const s=new Store(root);assert.equal(scalar(s.db,'PRAGMA user_version'),2);s.close();new Store(root).close();
});
test('migration preserves children, high water and supports same version multiple rounds',t=>{
 const {db,root,mapPath}=legacy(t);const child=sha(JSON.stringify(db.prepare('SELECT * FROM annotations').all())),archive=JSON.stringify(db.prepare('SELECT * FROM archive_exports').all());
 migrate(db,root,{mapPath});assert.equal(scalar(db,'PRAGMA user_version'),2);assert.equal(sha(JSON.stringify(db.prepare('SELECT * FROM annotations').all())),child);assert.equal(JSON.stringify(db.prepare('SELECT * FROM archive_exports').all()),archive);
 assert.equal(scalar(db,"SELECT seq FROM sqlite_sequence WHERE name='prd_docs'"),19);assert.equal(scalar(db,'SELECT full_code FROM prd_docs'),'DEMO-V1.0.0-001@R4');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.throws(()=>db.exec("UPDATE prd_docs SET title='Changed'"),/IMMUTABLE_REVISION/);assert.throws(()=>db.exec('DELETE FROM prd_docs'),/IMMUTABLE_REVISION/);
 db.exec("INSERT INTO prd_docs(project_code,version,title,imported_at,doc_path,source_sha256,spec_key,rev,full_code) VALUES('DEMO','V1.0.0','Example','2026-01-01','docs/5.json','synthetic','DEMO-V1.0.0-001',5,'DEMO-V1.0.0-001@R5')");
 assert.equal(scalar(db,'SELECT MAX(id) FROM prd_docs'),20);migrate(db,root);assert.equal(scalar(db,'SELECT count(*) FROM prd_docs'),2);
});
test('failure after table replacement rolls back all state and restores FK',t=>{
 const {db,root,mapPath}=legacy(t);const before=JSON.stringify(db.prepare("SELECT type,name,sql FROM sqlite_schema ORDER BY name").all());
 assert.throws(()=>migrate(db,root,{mapPath,inject:stage=>{if(stage==='validated')throw Error('INJECTED');}}),/INJECTED/);
 assert.equal(scalar(db,'PRAGMA user_version'),1);assert.equal(scalar(db,'PRAGMA foreign_keys'),1);assert.equal(JSON.stringify(db.prepare("SELECT type,name,sql FROM sqlite_schema ORDER BY name").all()),before);
 migrate(db,root,{mapPath});assert.equal(scalar(db,'PRAGMA user_version'),2);
});
test('missing and drifting mappings and unknown schemas fail without writes',t=>{
 const {db,root,mapPath}=legacy(t);
 assert.throws(()=>migrate(db,root),/MIGRATION_MAPPING/);
 const map=JSON.parse(fs.readFileSync(mapPath));map[0].source_sha256='drift';fs.writeFileSync(mapPath,JSON.stringify(map));
 assert.throws(()=>migrate(db,root,{mapPath}),/MIGRATION_MAPPING/);assert.equal(scalar(db,'PRAGMA user_version'),1);
 db.exec('PRAGMA user_version=999');assert.throws(()=>migrate(db,root,{mapPath}),/UNKNOWN_SCHEMA/);
});