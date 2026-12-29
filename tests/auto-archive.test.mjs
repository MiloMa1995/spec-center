import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {fixture,annotation} from './helpers.mjs';
import {resolveCode} from '../src/revisions.mjs';
import {Store,sha} from '../src/store.mjs';

test('partial resolve stays writable; last resolution freezes exactly once with immutable snapshots',async t=>{
 const f=await fixture(t),a=f.store.add(1,annotation(f.store),'local-reviewer'),b=f.store.add(1,annotation(f.store),'local-reviewer'),code=f.first.full_code;
 assert.equal(resolveCode(f.store,code,[a.id],'fixed').archived,false);
 assert.equal(f.store.doc(1).is_archived,0);
 const result=resolveCode(f.store,code,[b.id],'fixed');assert.equal(result.archived,true);
 const bytes=f.store.exportBytes(result.archive,'json');assert.ok(JSON.parse(bytes).annotations.every(a=>a.status==='resolved'));
 assert.equal(resolveCode(f.store,code,[a.id,b.id],'fixed').unchanged,2);
 assert.equal(f.store.get('SELECT COUNT(*) n FROM archive_exports').n,1);
 assert.equal(sha(f.store.exportBytes(f.store.archive(1),'json')),sha(bytes));
 assert.throws(()=>f.store.add(1,annotation(f.store),'local-reviewer'),e=>e.code==='ARCHIVED');
 assert.equal((await f.request('/api/docs/1/status','PATCH',{status:'approved'})).status,409);
 assert.throws(()=>resolveCode(f.store,code,[a.id],'changed'),e=>e.code==='RESOLUTION_CONFLICT');
});
test('invalid batch and snapshot disk failure roll back resolution; retry succeeds',async t=>{
 const f=await fixture(t),a=f.store.add(1,annotation(f.store),'local-reviewer'),code=f.first.full_code;
 assert.throws(()=>resolveCode(f.store,code,[a.id,999],'fixed'),e=>e.code==='BATCH_CONFLICT');
 const rename=fs.renameSync;
 try{fs.renameSync=()=>{throw Error('synthetic disk failure');};assert.throws(()=>resolveCode(f.store,code,[a.id],'fixed'));}finally{fs.renameSync=rename;}
 const row=f.store.get('SELECT * FROM annotations WHERE id=?',a.id);assert.equal(row.status,'open');assert.equal(row.resolved_at,null);
 assert.equal(f.store.doc(1).is_archived,0);assert.equal(f.store.get('SELECT COUNT(*) n FROM archive_exports').n,0);
 assert.equal(resolveCode(f.store,code,[a.id],'fixed').archived,true);
});
test('a competing WAL writer cannot insert between final resolution and snapshot publication',async t=>{
 const f=await fixture(t),a=f.store.add(1,annotation(f.store),'local-reviewer'),body=annotation(f.store),other=new Store(f.store.root,{cleanup:false});
 const rename=fs.renameSync;let attempts=0;
 try{fs.renameSync=(from,to)=>{if(String(to).includes('archives')&&!String(to).includes('.pending-')){attempts++;assert.equal(other.get('SELECT status FROM annotations WHERE id=?',a.id).status,'open');assert.throws(()=>other.add(1,body,'local-reviewer'),/busy|locked/i);}return rename(from,to);};
  assert.equal(resolveCode(f.store,f.first.full_code,[a.id],'fixed').archived,true);
 }finally{fs.renameSync=rename;}
 try{assert.equal(attempts,1);assert.throws(()=>other.add(1,body,'local-reviewer'),e=>e.code==='ARCHIVED');}finally{other.close();}
});
test('independent processes resolving the last two notes serialize and create one export',async t=>{
 const f=await fixture(t),ids=[f.store.add(1,annotation(f.store),'local-reviewer').id,f.store.add(1,annotation(f.store),'local-reviewer').id];
 const workers=ids.map(()=>fork(new URL('./resolve-worker.mjs',import.meta.url),[f.store.root],{stdio:['ignore','ignore','ignore','ipc']}));
 t.after(()=>workers.forEach(w=>{if(w.connected)w.disconnect();}));
 await Promise.all(workers.map(w=>once(w,'message')));
 const results=workers.map((w,i)=>{const result=once(w,'message');w.send({code:f.first.full_code,ids:[ids[i]]});return result;});
 const values=(await Promise.all(results)).map(([r])=>r);assert.ok(values.every(r=>r.ok));assert.deepEqual(values.map(r=>r.data.archived).sort(),[false,true]);
 assert.equal(f.store.get('SELECT COUNT(*) n FROM archive_exports').n,1);assert.equal(f.store.doc(1,true).is_archived,1);
});
