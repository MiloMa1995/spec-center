import test from 'node:test';
import assert from 'node:assert/strict';
import {validate} from '../src/validator.mjs';
import {contract} from '../src/spec-service.mjs';
import {publishLint} from '../src/publish-lint.mjs';
import {fixture} from './helpers.mjs';
test('safe table tree accepts text only, rejects attributes and unsafe tags',()=>{
 const d=structuredClone(contract.example),b=d.content.blocks[0];
 b.rich={tag:'table',children:[{tag:'tbody',children:[{tag:'tr',children:[{tag:'td',children:[{text:b.text}]}]}]}]};
 assert.equal(validate(d,contract).ok,true);
 for(const bad of [{...b.rich,style:'color:red'},{...b.rich,onclick:'run()'},{tag:'iframe',children:[]}]){b.rich=bad;assert.equal(validate(d,contract).ok,false);}
});
test('focus tab must reference the containing section; rich mismatch blocks publication',()=>{
 const d=structuredClone(contract.example),s=d.content.sections[0];s.tabs=[{key:'mock-tab',label:'合成状态',hash:null}];
 s.cards[0].focus={x:0,y:0,w:20,h:30,tab:'mock-tab'};assert.equal(validate(d,contract).ok,true);
 s.cards[0].focus.tab='missing';assert.ok(validate(d,contract).errors.some(e=>e.code==='UNKNOWN_TAB'));
 d.content.blocks[0].rich={text:'合成不匹配正文'};assert.ok(validate(d,contract).errors.some(e=>e.code==='RICH_TEXT_MISMATCH'));
});
test('image rectangles reject partial, nonfinite, zero and out-of-bounds dimensions while preserving old points',async t=>{
 const {store,first,request}=await fixture(t),d=store.detail(first.id),b=d.content.blocks.find(b=>b.images.length),hash=b.images[0];
 const body={chapter:b.chapter,quote:'',comment:'合成框选意见',kind:'image',anchor_json:{block:b.id,hash,x:.2,y:.3}};
 for(const dims of [{},{w:.4,h:.5}])assert.equal((await request('/api/docs/'+d.id+'/annotations','POST',{...body,anchor_json:{...body.anchor_json,...dims}})).status,201);
 for(const dims of [{w:.3},{w:0,h:.2},{w:.9,h:.1},{w:.1,h:.9},{w:'0.1',h:.1}])assert.equal((await request('/api/docs/'+d.id+'/annotations','POST',{...body,anchor_json:{...body.anchor_json,...dims}})).status,400);
});
test('publish advisory lint is deterministic and preserves complete six-chapter template',()=>{
 assert.deepEqual(publishLint(contract.example),[]);
 const d=structuredClone(contract.example);d.content.sections=[];d.content.blocks[0].text='判断逻辑自动处理';
 const result=publishLint(d);assert.deepEqual(result,publishLint(d));assert.equal(result.filter(w=>w.code==='MISSING_CHAPTER').length,6);assert.ok(result.some(w=>w.code==='VAGUE_WORD'));assert.ok(result.some(w=>w.code==='MISSING_EXAMPLES'));
});
