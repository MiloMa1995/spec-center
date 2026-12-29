import test from 'node:test';
import assert from 'node:assert/strict';
import {validate} from '../src/validator.mjs';
import {contract,imageAsset} from '../src/spec-service.mjs';
test('minimal template, optional addition compatibility, error locations and deterministic results',()=>{
 const draft=structuredClone(contract.example);const start=performance.now();assert.deepEqual(validate(draft,contract),{ok:true,errors:[]});console.log('template_ms='+ (performance.now()-start).toFixed(3));
 const next=structuredClone(contract);next.schema_version='v1.1';next.versions['v1.1']={compatible:true};assert.equal(validate(draft,next).ok,true);
 delete draft.title;assert.ok(validate(draft,contract).errors.some(e=>e.path==='/title'&&e.code==='REQUIRED'));
});
test('unsafe content, unknown modules, broken references, versions and fake image rejected',()=>{
 for(const mutate of [
 d=>d.schema_version='v99.0',d=>d.content.script='alert(1)',d=>d.content.blocks[0].text='https://example.com',
 d=>d.content.sections[0].cards[0].block='missing',d=>d.content.blocks[0].rich={tag:'script',children:[]},
 d=>Object.defineProperty(d.content,'__proto__',{value:{},enumerable:true})
 ]){const d=structuredClone(contract.example);mutate(d);const a=validate(d,contract);assert.equal(a.ok,false);assert.deepEqual(a,validate(d,contract));}
 assert.throws(()=>imageAsset({hash:'a'.repeat(64),data:'data:image/png;base64,YQ=='}),e=>e.code==='INVALID_IMAGE');
});
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Store,sha} from '../src/store.mjs';
import {dispatch} from '../src/spec-service.mjs';
import {png} from './helpers.mjs';
test('image limits, declared type, digest and shared assets across immutable revisions',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'asset-flow-')),store=new Store(root);
 t.after(()=>{store.close();fs.rmSync(root,{recursive:true,force:true});});
 const bytes=Buffer.from(png,'base64'),asset={hash:sha(bytes),data:'data:image/png;base64,'+png};
 for(const a of [{...asset,hash:'0'.repeat(64)},{...asset,data:'data:image/jpeg;base64,'+png},{...asset,data:'data:image/svg+xml;base64,'+png}])assert.throws(()=>imageAsset(a),e=>e.code==='INVALID_IMAGE');
 const huge=Buffer.alloc(contract.limits.image_bytes+1);huge.set(bytes.subarray(0,8));
 assert.throws(()=>imageAsset({hash:sha(huge),data:'data:image/png;base64,'+huge.toString('base64')}),e=>e.code==='INVALID_IMAGE');
 const draft=structuredClone(contract.example);draft.content.assets=[asset];draft.content.blocks[0].images=[asset.hash];
 assert.equal(dispatch(store,{op:'publish',draft}).ok,true);
 const pulled=dispatch(store,{op:'pull',code:'DEMO-V1.0.0-001@R1'}).data.draft;
 assert.equal(pulled.content.assets[0].data,asset.data);pulled.rev='R2';
 assert.equal(dispatch(store,{op:'publish',draft:pulled,baseRev:'R1'}).ok,true);
 assert.equal(fs.readdirSync(store.file('assets')).length,1);assert.equal(sha(fs.readFileSync(store.file('assets/'+asset.hash+'.png'))),asset.hash);
 const oversized=structuredClone(contract.example);oversized.title='x'.repeat(contract.limits.draft_bytes);
 assert.equal(dispatch(store,{op:'publish',draft:oversized}).status,413);
 assert.equal(store.get('SELECT COUNT(*) n FROM prd_docs').n,2);
});
