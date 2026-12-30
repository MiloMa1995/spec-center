import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers.mjs';
import {validate} from '../src/validator.mjs';
import {contract} from '../src/spec-service.mjs';
test('chapter tab image anchors retain existence, coordinates and chapter boundaries',async t=>{
 const {store,first,request}=await fixture(t),d=store.doc(first.id),c=store.content(d),hash=c.assets[0].hash,b=c.blocks[0];
 b.images=[];c.sections=[{id:'s1',title:'One',tabs:[{key:'full',hash}],cards:[{block:b.id}]},{id:'s2',title:'Two',tabs:[],cards:[{block:'other'}]}];c.blocks.push({id:'other',chapter:'Two',text:'other',images:[]});
 const fs=await import('node:fs');fs.writeFileSync(store.file(d.doc_path),JSON.stringify(c));
 const body={chapter:'One',quote:'',comment:'synthetic image note',kind:'image',anchor_json:{block:b.id,hash,x:.5,y:.5}};
 assert.equal((await request('/api/docs/'+d.id+'/annotations','POST',body)).status,201);
 for(const anchor of [{...body.anchor_json,hash:'0'.repeat(64)},{...body.anchor_json,block:'other'},{...body.anchor_json,x:-.1},{...body.anchor_json,y:1.1}]){const r=await request('/api/docs/'+d.id+'/annotations','POST',{...body,anchor_json:anchor});assert.equal(r.status,400);assert.equal(r.data.error.code,'INVALID_ANCHOR');}
});
test('image without focus warns without rejecting text-only or legacy drafts',()=>{
 const d=structuredClone(contract.example);assert.equal(validate(d,contract).ok,true);
 d.content.sections[0].tabs=[{key:'full',label:'Full',hash:null}];assert.equal(validate(d,contract).warnings,undefined);
 d.content.sections[0].tabs[0].hash='a'.repeat(64);assert.equal(validate(d,contract).warnings[0].code,'IMAGE_WITHOUT_FOCUS');
 d.content.sections[0].cards[0].focus={x:0,y:0,w:10,h:10};assert.equal(validate(d,contract).warnings,undefined);
});
