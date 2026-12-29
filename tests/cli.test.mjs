import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {argsToRequest,connection,newer,writePull} from '../scripts/spec-cli.mjs';
test('all five commands parse and preserve Chinese spaces',()=>{
 assert.equal(argsToRequest(['guide']).req.op,'guide');
 assert.equal(argsToRequest(['list','--project','DEMO']).req.project,'DEMO');
 assert.equal(argsToRequest(['pull','DEMO-V1.0.0-001@R1','--out','中文 空格']).out,'中文 空格');
 assert.equal(argsToRequest(['resolve','DEMO-V1.0.0-001@R1','--ids','1,2','--note','合成 结论']).req.note,'合成 结论');
 assert.throws(()=>argsToRequest(['guide','--project','DEMO']));
 assert.throws(()=>argsToRequest(['list','--project','DEMO','--project','OTHER']));
});
test('configuration rejects shell injection, env overrides local and compares numeric versions',()=>{
 const local={SPEC_SSH_TARGET:'example-host',SPEC_REMOTE_DIR:'/srv/spec-center',SPEC_CONTAINER:'spec',SPEC_PUBLIC_URL:'https://example.com'};
 assert.equal(connection({SPEC_CONTAINER:'other'},local).SPEC_CONTAINER,'other');
 for(const bad of ['-oProxyCommand=bad','x;bad','../bad','x y'])assert.throws(()=>connection({SPEC_SSH_TARGET:bad},local));
 assert.throws(()=>connection({SPEC_REMOTE_DIR:'/srv/../bad'},local));
 assert.ok(newer('v1.10','v1.9'));assert.equal(newer('v1.9','v1.10'),false);
});
test('pull output is exclusive and command arguments never write into existing directories',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cli-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const out=path.join(dir,'中文 空格');writePull(out,{draft:{title:'Example'},annotations:[]});
 assert.ok(fs.existsSync(path.join(out,'draft.json')));assert.throws(()=>writePull(out,{draft:{},annotations:[]}));
});
// Exercise the real CLI pipeline with an isolated, deterministic SSH boundary.
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {main} from '../scripts/spec-cli.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';
import {Store} from '../src/store.mjs';
test('five commands communicate, cache upgrade including failures, round trip and disconnect',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cli-flow-')),store=new Store(path.join(dir,'data'));
 t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports();store.close();fs.rmSync(dir,{recursive:true,force:true});});
 t.mock.method(os,'homedir',()=>dir);
 const env={SPEC_SSH_TARGET:'example-host',SPEC_REMOTE_DIR:'/srv/spec-center',SPEC_CONTAINER:'spec',SPEC_PUBLIC_URL:'https://example.com'};
 for(const [k,v] of Object.entries(env)){const old=process.env[k];process.env[k]=v;t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});}
 let disconnect=false,latest='v1.0',out=[],err=[];
 t.mock.method(console,'log',s=>out.push(s));t.mock.method(console,'error',s=>err.push(s));
 t.mock.method(childProcess,'spawnSync',(cmd,args,options)=>{
  assert.equal(cmd,'ssh');assert.equal(options.shell,false);assert.ok(args.includes('StrictHostKeyChecking=yes'));
  if(disconnect)return {status:255,stdout:''};
  const response=dispatch(store,JSON.parse(options.input));response.latest_schema_version=latest;
  return {status:response.ok?0:1,stdout:JSON.stringify(response)};
 });syncBuiltinESMExports();
 const run=args=>{out=[];err=[];const exit=main(args);return {exit,data:out.length?JSON.parse(out[0]):null,err:err.join('\n')};};
 assert.equal(run(['guide']).exit,0);
 const draft=path.join(dir,'中文 原稿.json');fs.writeFileSync(draft,JSON.stringify(contract.example));
 const pub=run(['publish',draft]);assert.equal(pub.exit,0);assert.equal(pub.data.data.url,'https://example.com/review/DEMO-V1.0.0-001@R1');
 assert.equal(run(['list','--project','DEMO']).data.data.length,1);
 const target=path.join(dir,'中文 输出');assert.equal(run(['pull',pub.data.data.full_code,'--out',target]).exit,0);
 assert.equal(run(['pull',pub.data.data.full_code,'--out',target]).exit,1);
 const round=JSON.parse(fs.readFileSync(path.join(target,'draft.json')));round.rev='R2';fs.writeFileSync(draft,JSON.stringify(round));
 assert.equal(run(['publish',draft,'--base-rev','R1']).exit,0);
 latest='v1.10';const failed=run(['publish',draft,'--base-rev','R1']);assert.equal(failed.data.status,409);assert.match(failed.err,/guide/);
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'.spec-cli/schema-version.json'))).schema_version,'v1.0');
 assert.equal(run(['resolve',pub.data.data.full_code,'--ids','999','--note','合成 结论']).exit,1);
 disconnect=true;assert.equal(run(['guide']).exit,1);
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'.spec-cli/schema-version.json'))).schema_version,'v1.0');
});
