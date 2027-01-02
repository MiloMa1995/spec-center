import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {main} from '../scripts/spec-cli.mjs';
import {V3Store} from '../src/store-v3.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';
test('v3 CLI controlled SSH registration, filtered list, review R10 to R11 and audited waiver',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mock-v3-cli-')),s=new V3Store(path.join(dir,'data'));
 t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports();s.close();fs.rmSync(dir,{recursive:true,force:true});});
 t.mock.method(os,'homedir',()=>dir);
 for(const [k,v] of Object.entries({SPEC_SSH_TARGET:'mock-host',SPEC_REMOTE_DIR:'/srv/mock',SPEC_CONTAINER:'mock',SPEC_PUBLIC_URL:'https://example.com'})){const old=process.env[k];process.env[k]=v;t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});}
 let output=[];t.mock.method(console,'log',v=>output.push(v));t.mock.method(console,'error',()=>{});
 t.mock.method(childProcess,'spawnSync',(cmd,args,opt)=>{assert.equal(cmd,'ssh');assert.equal(opt.shell,false);assert.ok(args.includes('StrictHostKeyChecking=yes'));const r=dispatch(s,JSON.parse(opt.input));return {status:r.ok?0:1,stdout:JSON.stringify(r)};});syncBuiltinESMExports();
 const run=args=>{output=[];const exit=main(args);return {exit,response:output.length?JSON.parse(output[0]):null};};
 assert.equal(run(['project','register','--code','MOCK','--name','合成系统','--subtitle','长期合成定位']).exit,0);
 assert.equal(run(['project','register','--code','MOCK','--name','合成系统','--subtitle','长期合成定位']).response.status,409);
 assert.equal(run(['project','list']).response.data.find(p=>p.project_code==='MOCK').project_code,'MOCK');
 let row;for(let rev=1;rev<=10;rev++){const d=structuredClone(contract.example);d.content.assets=[];row=s.publish({...d,project:'MOCK',doc_type:'iteration',rev,title:'Synthetic'},rev>1?{expected_rev:rev-1}:{});}
 const block=s.content(s.doc(row.id)).blocks[0];const note=s.add(row.id,{chapter:block.chapter,quote:block.text,comment:'Synthetic change',kind:'text',anchor_json:{block:block.id,start:0,end:block.text.length}},'mock-owner');
 const next={...structuredClone(contract.example),project:'MOCK',doc_type:'iteration',rev:'R11'};next.content.blocks[0].text='Synthetic revised target';
 const file=path.join(dir,'draft.json'),review=path.join(dir,'review.json');fs.writeFileSync(file,JSON.stringify(next));fs.writeFileSync(review,JSON.stringify({baseCode:row.full_code,handling:[{id:note.id,action:'implemented',reason:'Synthetic reason',evidence:['b1'],rule_changed:false}]}));
 assert.equal(run(['publish',file,'--base-rev','R10','--review',review]).exit,0);
 assert.equal(s.annotations(row.id)[0].status,'resolved');assert.equal(s.doc(row.id).is_frozen,1);
 const listed=run(['list','--project','MOCK']).response.data;assert.equal(listed.length,11);assert.equal(listed[0].rev,11);assert.equal(listed[0].open_count,0);
 const latest=s.getByCode('MOCK-V1.0.0-001@R11');s.add(latest.id,{chapter:block.chapter,quote:'Synthetic',comment:'Synthetic open',kind:'text',anchor_json:{block:block.id,start:0,end:9}},'mock-owner');
 assert.equal(run(['launch','MOCK-V1.0.0-001']).response.error.code,'OPEN_NOTES_ON_LAUNCH');
 assert.equal(run(['launch','MOCK-V1.0.0-001','--waiver-reason','Synthetic approved waiver']).exit,0);
 assert.equal(s.get('SELECT count(*) n FROM launch_waivers').n,1);assert.equal(s.doc(latest.id).status,'launched');
});
