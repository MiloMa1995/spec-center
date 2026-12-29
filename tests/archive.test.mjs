import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {importPrd} from '../src/importer.mjs';import {fixture,annotation} from './helpers.mjs';import {sha,Store} from '../src/store.mjs';import {backupBundle,verifyBundle} from '../src/backup.mjs';
test('parallel HTTP unique numbering, bounded busy, immutable archive and restored bundle usable',async t=>{const f=await fixture(t);const writes=await Promise.all(Array.from({length:12},()=>f.request('/api/docs/1/annotations','POST',annotation(f.store))));assert.ok(writes.every(r=>r.status===201));assert.equal(new Set(f.store.annotations(1).map(a=>a.num)).size,12);
 const lock=new DatabaseSync(f.store.file('spec.db'));lock.exec('BEGIN IMMEDIATE');const start=Date.now();assert.throws(()=>f.store.add(1,annotation(f.store),'local-reviewer'));assert.ok(Date.now()-start<2500);lock.exec('ROLLBACK');lock.close();
 const original=fs.renameSync;try{fs.renameSync=()=>{throw new Error('synthetic disk failure');};assert.throws(()=>f.store.archive(1));assert.equal(f.store.doc(1).is_archived,0);assert.equal(f.store.get('SELECT count(*) n FROM archive_exports').n,0);}finally{fs.renameSync=original;}
 const a=f.store.annotations(1)[0];await Promise.all([f.request('/api/ai/annotations/resolve','POST',{ids:[a.id],resolution_note:'fixed'},{Authorization:'Bearer synthetic-test-only'}),f.request('/api/docs/1/archive','POST',{})]);const e=f.store.get('SELECT * FROM archive_exports WHERE doc_id=1');assert.ok(e);assert.equal(f.store.archive(1).id,e.id);assert.equal(sha(f.store.exportBytes(e,'json')),e.json_sha256);assert.equal(sha(f.store.exportBytes(e,'md')),e.md_sha256);assert.equal((await f.request('/api/docs/1/status','PATCH',{status:'approved'})).status,409);
 const dest=path.join(f.dir,'backup');backupBundle(f.store,dest);const counts=verifyBundle(dest);assert.equal(counts.annotations,12);assert.throws(()=>backupBundle(f.store,dest));const restored=new Store(dest);try{assert.equal(restored.get('SELECT count(*) n FROM annotations').n,12);assert.ok(restored.exportBytes(restored.get('SELECT * FROM archive_exports'),'json'));const clean=importPrd(restored,f.source,{project:'DEMO',version:'V3.0.0',title:'restored mock',name:'mock'});assert.ok(restored.add(clean.id,annotation(restored,clean.id),'local-reviewer').id);assert.equal(restored.content(restored.doc(1,true)).blocks.length,1);assert.throws(()=>restored.add(1,annotation(f.store),'local-reviewer'));}finally{restored.close();}
 const artifact=f.store.file(e.json_path);fs.appendFileSync(artifact,'corruption');assert.throws(()=>f.store.exportBytes(e,'json'),x=>x.status===503);
});
test('backup lock failure preserves SQLITE_BUSY, publishes nothing and retries after release',async t=>{
 const f=await fixture(t),lock=new DatabaseSync(f.store.file('spec.db')),dest=path.join(f.dir,'locked-backup');
 lock.exec('BEGIN IMMEDIATE');const start=Date.now();
 try{assert.throws(()=>backupBundle(f.store,dest),e=>e.errcode===5);assert.ok(Date.now()-start<2500);assert.equal(fs.existsSync(dest),false);assert.equal(fs.existsSync(dest+'.pending'),false);}
 finally{lock.exec('ROLLBACK');lock.close();}
 backupBundle(f.store,dest);assert.equal(verifyBundle(dest).prd_docs,1);
});

for(const cleanup of [false,true])test(`startup cleanup=${cleanup} cannot quarantine an archive between rename and commit`,async t=>{
 const f=await fixture(t),original=fs.renameSync;
 let attempts=0,opened;
 try{
  fs.renameSync=(from,to)=>{
   const result=original(from,to);
   if(path.dirname(to)===f.store.file('archives')){
    attempts++;
    // A second real WAL connection starts while the archive owns BEGIN IMMEDIATE.
    // Default startup must fail closed with SQLITE_BUSY rather than inspect uncommitted exports.
    if(cleanup)assert.throws(()=>new Store(f.store.root),e=>e.errcode===5);
    else {opened=new Store(f.store.root,{cleanup:false});assert.equal(opened.get('SELECT count(*) n FROM archive_exports').n,0);opened.close();opened=null;}
    assert.deepEqual(fs.readdirSync(f.store.file('quarantine')),[]);
    assert.ok(fs.existsSync(to));
   }
   return result;
  };
  const row=f.store.archive(1);
  assert.equal(attempts,1);assert.equal(f.store.doc(1,true).is_archived,1);
  assert.equal(f.store.get('SELECT count(*) n FROM archive_exports').n,1);
  assert.deepEqual(fs.readdirSync(f.store.file('quarantine')),[]);
  for(const format of ['json','md']){
   const response=await fetch(f.c.origin+'/api/archives?doc_id=1&format='+format);assert.equal(response.status,200);assert.equal(sha(Buffer.from(await response.arrayBuffer())),row[format+'_sha256']);
   // Check both downloads and direct export integrity.
   assert.equal(sha(f.store.exportBytes(row,format)),row[format+'_sha256']);
  }
 }finally{fs.renameSync=original;opened?.close();}
 const restarted=new Store(f.store.root);
 try{
  const row=restarted.get('SELECT * FROM archive_exports WHERE doc_id=1');
  for(const format of ['json','md'])assert.equal(sha(restarted.exportBytes(row,format)),row[format+'_sha256']);
  assert.deepEqual(fs.readdirSync(restarted.file('quarantine')),[]);
 }finally{restarted.close();}
});
