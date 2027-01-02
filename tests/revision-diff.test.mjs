import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRevision,revisionDiff} from '../public/revision-diff.js';
const before={blocks:[{id:'mock_block',chapter:'Mock',text:'Before',images:['mock_hash']}],sections:[{id:'mock_section',title:'Mock',cards:[{block:'mock_block'}],tabs:[]}]};
const notes=[{id:1,status:'open',anchor_json:{block:'mock_block',hash:'mock_hash'}}];
test('explicit replacement cannot be closed by text alone; legitimate reuse passes',()=>{
 const after=structuredClone(before);after.blocks[0].text='After';
 const action={id:1,action:'implemented',reason:'Synthetic change',evidence:['mock_block']};
 assert.equal(checkRevision(before,after,notes,[action]).ok,true);
 assert.equal(checkRevision(before,after,notes,[{...action,replace_image:true}]).ok,false);
 after.blocks[0].images=['mock_new_hash'];
 assert.equal(checkRevision(before,after,notes,[{...action,replace_image:true}]).ok,true);
 assert.equal(checkRevision(before,after,notes,[{...action,rule_changed:true}]).ok,false);
});

test('C2 original target is checked by stable section and tab rather than other images or order',()=>{
 const a=structuredClone(before);a.sections[0].tabs=[{key:'a',hash:'A'},{key:'b',hash:'B'}];
 const n=[{id:1,status:'open',anchor_json:{block:'mock_block',hash:'A',x:.3,y:.5}}];
 const h=[{id:1,action:'implemented',reason:'Mock image edit',evidence:['mock_block'],replace_image:true}];
 const check=b=>checkRevision(a,b,n,h);
 const b=structuredClone(a);b.sections[0].tabs[1].hash='C';assert.equal(check(b).ok,false);
 const swapped=structuredClone(a);swapped.sections[0].tabs.reverse();assert.equal(check(swapped).ok,false);
 const correct=structuredClone(a);correct.sections[0].tabs[0].hash='C';assert.equal(check(correct).ok,true);assert.equal(check(correct).requires_review,false);
 assert.equal(checkRevision(a,a,n,[{...h[0],replace_image:false,action:'decline'}]).ok,true);
 const removed=structuredClone(a);removed.sections[0].tabs.shift();assert.equal(check(removed).requires_review,true);
 const ambiguous=structuredClone(a);ambiguous.sections[0].tabs[1].hash='A';assert.equal(checkRevision(ambiguous,correct,n,h).requires_review,true);
});
test('unchanged claims block; reasoned non-adoption and unknown semantics require review',()=>{
 assert.equal(checkRevision(before,before,notes,[{id:1,action:'implemented',reason:'Mock',evidence:['mock']}]).ok,false);
 const declined=checkRevision(before,before,notes,[{id:1,action:'decline',reason:'Approved reuse'}]);
 assert.equal(declined.ok,true);assert.equal(declined.requires_review,true);
 assert.equal(checkRevision(before,before,notes).requires_review,true);
});
test('deletions and changes in design tabs stay attached to stable IDs',()=>{
 const after=structuredClone(before);after.sections[0].tabs=[{key:'mock_tab',hash:'mock_new_hash'}];
 assert.equal(revisionDiff(before,after,notes)[0].kind,'changed');
 after.blocks=[];assert.equal(revisionDiff(before,after,notes)[0].kind,'removed');
});

test('empty optional fields and key order do not manufacture an implemented change',()=>{
 const full={blocks:[{id:'mock_block',chapter:'Mock',text:'Before',images:[],previews:[]}],sections:[{id:'mock_section',title:'Mock',tabs:[],cards:[{block:'mock_block',focus:null}]}]};
 const sparse={blocks:[{text:'Before',chapter:'Mock',id:'mock_block'}],sections:[{cards:[{block:'mock_block'}],title:'Mock',id:'mock_section'}]};
 const handling=[{id:1,action:'implemented',reason:'Mock claim',evidence:['mock_block']}];
 for(const [a,b] of [[full,sparse],[sparse,full]]){
  const frozen=JSON.stringify([a,b]);
  assert.equal(revisionDiff(a,b,notes)[0].kind,'unchanged');
  const result=checkRevision(a,b,notes,handling);
  assert.equal(result.ok,false);assert.ok(result.findings.some(f=>f.code==='UNCHANGED_IMPLEMENTATION'));
  assert.equal(JSON.stringify([a,b]),frozen,'comparison must not mutate inputs');
 }
 const ordered=structuredClone(full);ordered.sections[0].cards[0].focus={x:1,y:2,w:3,h:4,label:'Mock'};
 const reordered=structuredClone(ordered);reordered.sections[0].cards[0].focus={label:'Mock',h:4,w:3,y:2,x:1};
 assert.equal(revisionDiff(ordered,reordered,notes)[0].kind,'unchanged');
 for(const mutate of [c=>c.blocks[0].text='After',c=>c.blocks[0].images=['mock_new_hash'],c=>c.sections[0].cards[0].focus={x:1,y:2,w:3,h:4,label:'Mock'}]){
  const changed=structuredClone(full);mutate(changed);
  assert.equal(revisionDiff(full,changed,notes)[0].kind,'changed');
  assert.equal(checkRevision(full,changed,notes,handling).ok,true);
 }
});