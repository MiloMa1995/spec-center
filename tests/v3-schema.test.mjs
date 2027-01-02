import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {verifyV3} from '../src/migration-v3.mjs';
const ddl=fs.readFileSync(new URL('../src/schema-v3.sql',import.meta.url),'utf8');
const protections=fs.readFileSync(new URL('../src/protections-v3.sql',import.meta.url),'utf8');
function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec("PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON; CREATE TABLE projects(project_code TEXT PRIMARY KEY,name TEXT NOT NULL) STRICT; INSERT INTO projects VALUES('MOCK','Synthetic'),('OTHER','Synthetic');"+ddl+protections);
 return db;
}
const parent=(db,type='iteration',version='V1.2.0',seq='001',sha=null,project='MOCK')=>Number(db.prepare('INSERT INTO prds(project_code,doc_type,version,seq,status,code_sha,title,created_at) VALUES(?,?,?,?,?,?,?,?)').run(project,type,version,seq,type==='baseline'?'online':'in_progress',sha,'Synthetic','2027-01-02T00:00:00Z').lastInsertRowid);
const revision=(db,p,rev=1)=>Number(db.prepare('INSERT INTO prd_revisions(prd_id,rev,doc_path,source_sha256,schema_version,imported_at) VALUES(?,?,?,?,?,?)').run(p,rev,`mock-${p}-${rev}.json`,'synthetic-hash','v2.0','2027-01-02T00:00:00Z').lastInsertRowid);
const note=(db,r)=>Number(db.prepare("INSERT INTO annotations(revision_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(?,1,'mock','mock','mock','text','{}','mock-owner','2027-01-02T00:00:00Z')").run(r).lastInsertRowid);
test('strict parent identity, baseline uniqueness and no stored full_code',t=>{
 const db=fixture(t);
 for(const v of ['V1..0','V1.2.','V.1.2','V1.2.3.4','V1x.2.0','V1.2.a'])assert.throws(()=>parent(db,'iteration',v));
 for(const seq of [null,'000','999','01','abc'])assert.throws(()=>parent(db,'iteration','V1.2.0',seq));
 assert.throws(()=>parent(db,'baseline','V1.2.0',null,null),/BASELINE_SHA_REQUIRED|CHECK/);
 const p=parent(db,'baseline','V1.2.0',null,'abcdef0');revision(db,p);
 assert.throws(()=>parent(db,'baseline','V1.2.0',null,'abcdef0'),/UNIQUE/);
 const q=parent(db,'baseline','V1.3.0',null,'abcdef1');revision(db,q);
 assert.equal(db.prepare("SELECT count(*) n FROM prds WHERE status='online'").get().n,1);
 for(const table of ['prds','prd_revisions'])assert(!db.prepare(`PRAGMA table_info(${table})`).all().some(c=>c.name==='full_code'));
});
test('revision insertion freezes old notes and rejects replacement and moving',t=>{
 const db=fixture(t),p=parent(db),r=revision(db,p),a=note(db,r),s=revision(db,p,2);
 assert.equal(db.prepare('SELECT is_frozen FROM prd_revisions WHERE id=?').get(r).is_frozen,1);
 assert.throws(()=>note(db,r),/FROZEN_REVISION/);
 assert.throws(()=>db.prepare("UPDATE annotations SET comment='changed' WHERE id=?").run(a),/FROZEN_REVISION/);
 assert.throws(()=>db.prepare('UPDATE annotations SET revision_id=? WHERE id=?').run(s,a),/IMMUTABLE_ANNOTATION/);
 assert.throws(()=>db.prepare('DELETE FROM annotations WHERE id=?').run(a),/FROZEN_REVISION/);
 assert.throws(()=>db.exec(`INSERT OR REPLACE INTO prd_revisions SELECT * FROM prd_revisions WHERE id=${r}`),/IMMUTABLE_REVISION/);
 assert.throws(()=>db.prepare('UPDATE prd_revisions SET is_frozen=0 WHERE id=?').run(r),/IMMUTABLE_REVISION/);
});
test('launch checks only latest, exact waiver audit, preserves open and freezes all',t=>{
 const db=fixture(t),p=parent(db),r=revision(db,p);note(db,r);const s=revision(db,p,2),a=note(db,s);
 assert.throws(()=>db.prepare("UPDATE prds SET status='launched' WHERE id=?").run(p),/OPEN_NOTES_ON_LAUNCH/);
 const insert=db.prepare('INSERT INTO launch_waivers VALUES(?,?,?,?,?,?)');
 assert.throws(()=>insert.run(p,r,'mock-owner','2027-01-02','reason',JSON.stringify([a])),/INVALID_WAIVER/);
 assert.throws(()=>insert.run(p,s,'mock-owner','2027-01-02',' ','['+a+']'),/CHECK/);
 assert.throws(()=>insert.run(p,s,'mock-owner','2027-01-02','reason','[]'),/INVALID_WAIVER/);
 insert.run(p,s,'mock-owner','2027-01-02','mock exception',JSON.stringify([a]));
 assert.equal(db.prepare('SELECT status FROM prds WHERE id=?').get(p).status,'launched');
 assert.equal(db.prepare('SELECT status FROM annotations WHERE id=?').get(a).status,'open');
 assert.equal(db.prepare('SELECT count(*) n FROM prd_revisions WHERE is_frozen=0').get().n,0);
 assert.throws(()=>db.exec('DELETE FROM launch_waivers'),/IMMUTABLE_AUDIT/);
 assert.throws(()=>revision(db,p,3),/FROZEN_REVISION/);
});
test('cross-project source links rejected, linked source cannot be resolved early',t=>{
 const db=fixture(t),b=parent(db,'baseline','V1.2.0',null,'abcdef0'),s=revision(db,b),a=note(db,s);
 const other=revision(db,parent(db,'iteration','V1.2.0','001',null,'OTHER'));
 const target=revision(db,parent(db));
 const link=db.prepare('INSERT INTO source_links VALUES(?,?)');
 assert.throws(()=>link.run(a,other),/INVALID_SOURCE/);link.run(a,target);
 assert.throws(()=>db.prepare("UPDATE annotations SET status='resolved',resolved_at='2027-01-02',resolution_note='mock' WHERE id=?").run(a),/SOURCE_NOT_LAUNCHED/);
 assert.throws(()=>db.prepare('DELETE FROM annotations WHERE id=?').run(a),/SOURCE_NOT_LAUNCHED/);
});
test('standalone baseline retirement rolls back; altered trigger fingerprint is rejected',t=>{
 const db=fixture(t),p=parent(db,'baseline','V1.2.0',null,'abcdef0');revision(db,p);
 assert.throws(()=>db.prepare("UPDATE prds SET status='superseded' WHERE id=?").run(p),/FOREIGN KEY/);
 assert.equal(db.prepare('SELECT status FROM prds WHERE id=?').get(p).status,'online');
 db.exec('PRAGMA user_version=3');verifyV3(db);
 db.exec("DROP TRIGGER annotation_update; CREATE TRIGGER annotation_update BEFORE UPDATE ON annotations BEGIN SELECT 1; END;");
 assert.throws(()=>verifyV3(db),/SCHEMA_FINGERPRINT/);
});
