import test from 'node:test';import assert from 'node:assert/strict';import {fixture,annotation} from './helpers.mjs';
import {resolveCode} from '../src/revisions.mjs';
test('HTTP AI endpoints are disabled and local resolution remains atomic and idempotent',async t=>{
 const f=await fixture(t),a=f.store.add(1,annotation(f.store),'local-reviewer'),code=f.store.doc(1).full_code;
 for(const path of ['/api/ai/annotations?project=DEMO&version=V1.2.0&status=open','/api/ai/annotations/resolve'])assert.equal((await f.request(path)).status,403);
 assert.throws(()=>resolveCode(f.store,code,[a.id,999],'fixed'),e=>e.code==='BATCH_CONFLICT');
 assert.equal(f.store.get('SELECT status FROM annotations WHERE id=?',a.id).status,'open');
 assert.equal(resolveCode(f.store,code,[a.id],'fixed').updated,1);const time=f.store.get('SELECT resolved_at FROM annotations WHERE id=?',a.id).resolved_at;
 assert.equal(resolveCode(f.store,code,[a.id],'fixed').unchanged,1);assert.equal(f.store.get('SELECT resolved_at FROM annotations WHERE id=?',a.id).resolved_at,time);
 assert.throws(()=>resolveCode(f.store,code,[a.id],'different'),e=>e.code==='RESOLUTION_CONFLICT');
});