import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {Store} from '../src/store.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'revisions-')),store=new Store(root);
 t.after(()=>{store.close();fs.rmSync(root,{recursive:true,force:true});});
 return {root,store,draft:structuredClone(contract.example)};
}
test('immutable identity, duplicate, missing/stale baseline and clean next round',t=>{
 const {store,draft}=setup(t);const first=dispatch(store,{op:'publish',draft});assert.equal(first.status,200);
 assert.equal(dispatch(store,{op:'publish',draft}).error.code,'FULL_CODE_EXISTS');
 const next={...draft,rev:'R2'};
 assert.equal(dispatch(store,{op:'publish',draft:next}).error.current_rev,'R1');
 assert.equal(dispatch(store,{op:'publish',draft:next,baseRev:'R9'}).status,409);
 assert.equal(dispatch(store,{op:'publish',draft:next,baseRev:'R1'}).status,200);
 assert.equal(store.annotations(2).length,0);assert.equal(dispatch(store,{op:'list'}).data[0].current_rev,2);
 assert.throws(()=>store.run("UPDATE prd_docs SET doc_path='other' WHERE id=1"),/IMMUTABLE_REVISION/);
});
test('real WAL two processes accept only one publisher from the same base',async t=>{
 const {root,store,draft}=setup(t);assert.equal(dispatch(store,{op:'publish',draft}).ok,true);
 const children=[0,1].map(()=>fork(new URL('./revision-worker.mjs',import.meta.url),[root],{stdio:['ignore','ignore','inherit','ipc']}));
 t.after(()=>{for(const c of children)if(c.exitCode===null)c.kill();});
 await Promise.all(children.map(c=>once(c,'message')));
 const responses=children.map(c=>once(c,'message'));const exits=children.map(c=>once(c,'exit'));
 for(const c of children)c.send({...draft,rev:'R2'});
 const results=(await Promise.all(responses)).map(([v])=>v);
 await Promise.all(exits);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(store.get('SELECT COUNT(*) n FROM prd_docs').n,2);
});
test('lock contention is bounded 503 and failed document write leaves zero records',t=>{
 const {root,store,draft}=setup(t);const other=new Store(root);
 try{other.db.exec('BEGIN IMMEDIATE');const start=Date.now();assert.equal(dispatch(store,{op:'publish',draft}).status,503);assert.ok(Date.now()-start<2000);other.db.exec('ROLLBACK');}finally{other.close();}
 fs.rmdirSync(store.file('docs'));fs.writeFileSync(store.file('docs'),'blocked');
 assert.equal(dispatch(store,{op:'publish',draft}).ok,false);assert.equal(store.get('SELECT COUNT(*) n FROM prd_docs').n,0);
});