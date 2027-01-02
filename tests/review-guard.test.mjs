import test from 'node:test';import assert from 'node:assert/strict';
import {fixture,annotation} from './helpers.mjs';import {dispatch,contract} from '../src/spec-service.mjs';
import fs from 'node:fs';import path from 'node:path';
import {handoffText} from '../public/handoff.js';import {argsToRequest} from '../scripts/spec-cli.mjs';
test('guarded publish, contradiction, readback, targeted resolution and archived history',async t=>{
 const f=await fixture(t),draft=structuredClone(contract.example);draft.project='MOCK';draft.content.blocks[0].text='Synthetic original overview';
 const first=dispatch(f.store,{op:'publish',draft}).data;
 const a=f.store.add(first.id,annotation(f.store,first.id),'mock_owner');
 const pulled=dispatch(f.store,{op:'pull',code:first.full_code}).data;
 const next=pulled.draft;next.rev='R2';next.content.blocks[0].text='Synthetic revised target';
 const h={id:a.id,action:'implemented',reason:'Synthetic explanation',evidence:['b1'],rule_changed:true};
 const copied=handoffText({...first,project_code:'MOCK'},'spec-cli');
 const args=copied.match(/运行 spec-cli publish (.*?) 校验/)[1].split(' ');
 const file=path.join(f.dir,'mock-next.json'),review=path.join(f.dir,'mock-review.json');
 fs.writeFileSync(file,JSON.stringify(next));fs.writeFileSync(review,JSON.stringify({baseCode:first.full_code,handling:[h]}));
 args[0]=file;args[args.indexOf('--review')+1]=review;
 const req=argsToRequest(['publish',...args]).req;
 assert.equal(dispatch(f.store,req).error.code,'REVIEW_CONTRADICTION');
 req.review.handling[0].rule_changed=false;const pub=dispatch(f.store,req);assert.equal(pub.ok,true);
 const resolve={op:'resolve',code:first.full_code,ids:[a.id],note:'Verified',archive:true};
 assert.equal(dispatch(f.store,resolve).error.code,'REVIEW_READBACK_REQUIRED');
 const read=dispatch(f.store,{op:'pull',code:pub.data.full_code}).data;
 assert.ok(!read.draft.content.metadata.some(s=>s.startsWith('SPEC_REVIEW_V1:')));
 const result=dispatch(f.store,{...resolve,readback:read.readback});assert.equal(result.ok,true);
 const old=f.store.detail(first.id);assert.equal(old.is_archived,1);assert.equal(old.annotations[0].status,'archived');
 assert.match(old.annotations[0].resolution_note,/Synthetic explanation/);
 assert.equal(dispatch(f.store,{...resolve,readback:read.readback}).ok,true);
 console.log('NODE_RSS_BYTES='+process.memoryUsage().rss+' BUDGET_BYTES='+128*1024*1024+' NON_CONTAINER=true');
});

test('publish rejects empty-field and key-order only changes before persistence or resolution',async t=>{
 const f=await fixture(t),draft=structuredClone(contract.example);draft.project='MOCK';draft.content.blocks[0].text='Synthetic original overview';
 const first=dispatch(f.store,{op:'publish',draft}).data;
 const note=f.store.add(first.id,annotation(f.store,first.id),'mock_owner');
 const pulled=dispatch(f.store,{op:'pull',code:first.full_code}).data;
 const handling=[{id:note.id,action:'implemented',reason:'Mock claim',evidence:['b1']}];
 const variants=[
  d=>{for(const b of d.content.blocks){delete b.images;delete b.previews;}},
  d=>{for(const s of d.content.sections)delete s.tabs;},
  d=>{for(const s of d.content.sections)for(const c of s.cards)delete c.focus;},
  d=>{d.content.blocks=d.content.blocks.map(b=>Object.fromEntries(Object.entries(b).reverse()));},
  d=>{for(const s of d.content.sections){delete s.tabs;for(const c of s.cards)delete c.focus;}for(const b of d.content.blocks){delete b.images;delete b.previews;}}
 ];
 for(const mutate of variants){
  const next=structuredClone(pulled.draft);next.rev='R2';mutate(next);
  const result=dispatch(f.store,{op:'publish',draft:next,baseRev:'R1',review:{baseCode:first.full_code,handling}});
  assert.equal(result.ok,false);assert.equal(result.error.code,'REVIEW_CONTRADICTION');
  assert.ok(result.error.errors.some(e=>e.code==='UNCHANGED_IMPLEMENTATION'));
  assert.equal(f.store.get('SELECT id FROM prd_docs WHERE spec_key=? AND rev=2',first.spec_key),undefined);
  assert.equal(f.store.annotations(first.id).find(n=>n.id===note.id).status,'open');
 }
});