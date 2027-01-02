import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,annotation} from './helpers.mjs';
import {contract,dispatch} from '../src/spec-service.mjs';
import {sourceDestinations,sources} from '../src/spec-sources.mjs';
import {coordinateText} from '../scripts/image-coordinates.mjs';
test('master source stays unchanged, project boundaries and premature closure fail closed',async t=>{
 const {store,first}=await fixture(t),master=structuredClone(contract.example);Object.assign(master,{version:'V1.2.0',seq:'999'});
 const m=dispatch(store,{op:'publish',draft:master}).data;store.run("UPDATE prd_docs SET status='launched' WHERE id=?",m.id);
 const note=annotation(store,m.id);note.anchor_json.end=note.quote.length;const n=store.add(m.id,note,'mock-owner'),before=JSON.stringify(store.content(store.doc(m.id)));
 const next=structuredClone(contract.example);next.version='V1.3.0';next.content.metadata=['SPEC_SOURCE_V1:'+m.full_code+':'+n.id];
 assert.equal(dispatch(store,{op:'publish',draft:next}).ok,true);
 assert.equal(JSON.stringify(store.content(store.doc(m.id))),before);assert.equal(store.annotations(m.id)[0].status,'open');assert.equal(sourceDestinations(store,store.doc(m.id))[0].ids[0],n.id);
 assert.equal(dispatch(store,{op:'resolve',code:m.full_code,ids:[n.id],note:'mock conclusion'}).error.code,'SOURCE_NOT_LAUNCHED');
 next.project='OTHER';assert.equal(dispatch(store,{op:'publish',draft:next}).error.code,'INVALID_SOURCE');
 assert.throws(()=>sources({metadata:['SPEC_SOURCE_V1:bad:1']}));
 const launched=structuredClone(next);launched.project='DEMO';launched.seq='999';assert.equal(dispatch(store,{op:'publish',draft:launched}).ok,true);
 store.run("UPDATE prd_docs SET status='launched' WHERE full_code=?",'DEMO-V1.3.0-999@R1');
 assert.equal(dispatch(store,{op:'resolve',code:m.full_code,ids:[n.id],note:'new full master launched'}).ok,true);
 assert.equal(store.doc(m.id,true).is_archived,1);
});
test('PNG percent and pixel descriptions are deterministic and do not crop',()=>{
 const b=Buffer.alloc(24);b.write('PNG',1);b.writeUInt32BE(1000,16);b.writeUInt32BE(500,20);
 const data={draft:{content:{assets:[{hash:'mock-hash',data:'data:image/png;base64,'+b.toString('base64')}]}},annotations:[{kind:'image',num:1,anchor_json:{hash:'mock-hash',x:.18,y:.32,w:.28,h:.14}}]};
 const result=coordinateText(data);assert.match(result,/x:18.00%/);assert.match(result,/x:180px/);assert.match(result,/y:160px/);assert.match(result,/w:280px/);assert.match(result,/h:70px/);assert.equal(result,coordinateText(data));
});
