import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {contract} from '../src/spec-service.mjs';
import {validate} from '../src/validator.mjs';
import {publishLint} from '../src/publish-lint.mjs';
import {argsToRequest} from '../scripts/spec-cli.mjs';
const draft=()=>({...structuredClone(contract.example),schema_version:'v2.0',doc_type:'iteration',seq:'001',rev:1});
test('v3 vocabulary fingerprint and every advisory term',()=>{
 assert.equal(createHash('sha256').update(contract.vague_words.join('|')).digest('hex'),'a9112665e0426b9b460a806f6b86140063a658bb4daf8d966fe000bbd563d304');
 for(const word of contract.vague_words){const d=draft();d.content.blocks[0].text=word;assert.ok(publishLint(d).some(w=>w.code==='VAGUE_WORD'));}
});
test('v3 native identity, SHA, focus boundary and text consistency',()=>{
 const d=draft();assert.equal(validate(d,contract).ok,true);
 d.doc_type='baseline';d.seq=null;assert.equal(validate(d,contract).ok,false);d.code_sha='abcdef1';assert.equal(validate(d,contract).ok,true);
 const card=d.content.sections[0].cards[0];card.focus={x:90,y:0,w:10,h:100};assert.equal(validate(d,contract).ok,true);card.focus.w=11;assert.equal(validate(d,contract).ok,false);
 delete card.focus;d.content.blocks[0].rich={text:'different'};assert.equal(validate(d,contract).ok,false);
 d.content.blocks[0].text=['JOB',123].join('-');assert.ok(publishLint(d).some(w=>w.code==='BASELINE_PROCESS_LEAK'));
});
test('v3 CLI registration and launch parsing preserves controlled payload',()=>{
 assert.deepEqual(argsToRequest(['project','list']).req,{op:'project.list'});
 assert.deepEqual(argsToRequest(['project','register','--code','DEMO','--name','示例','--subtitle','长期定位']).req,{op:'project.register',project:{code:'DEMO',name:'示例',subtitle:'长期定位'}});
 assert.equal(argsToRequest(['launch','DEMO-V1.0.0-001','--waiver-reason','批准原因']).req.waiver_reason,'批准原因');
 assert.throws(()=>argsToRequest(['launch','DEMO-V1.0.0-001','--waiver-reason',' ']));
});
