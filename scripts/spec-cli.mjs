import {coordinateText} from './image-coordinates.mjs';
import {publishLint} from '../src/publish-lint.mjs';
import fs from 'node:fs';
import {validate} from '../src/validator.mjs';
import {contract} from '../src/spec-service.mjs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {parseCode} from '../src/identity.mjs';
import {checkFiles} from './check-revision.mjs';
export function connection(env=process.env,local={}){
 const get=k=>env[k]??local[k];
 const c=Object.fromEntries(['SPEC_SSH_TARGET','SPEC_REMOTE_DIR','SPEC_CONTAINER','SPEC_PUBLIC_URL'].map(k=>[k,get(k)]));
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(c.SPEC_SSH_TARGET||'')||!/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(c.SPEC_REMOTE_DIR||'')||!PATH_SAFE(c.SPEC_CONTAINER))throw Error('INVALID_CONFIG');
 const url=new URL(c.SPEC_PUBLIC_URL);if(url.protocol!=='https:'||url.origin!==c.SPEC_PUBLIC_URL||url.username||url.password)throw Error('INVALID_CONFIG');
 return c;
}
const PATH_SAFE=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(v);
export function newer(a,b){const parts=v=>/^v\d+(?:\.\d+)*$/.test(v||'')?v.slice(1).split('.').map(Number):[];const x=parts(a),y=parts(b);if(!y.length)return true;for(let i=0;i<Math.max(x.length,y.length);i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);}return false;}
export function argsToRequest(args){
 if(args[0]==='project'){if(!['list','register'].includes(args[1]))throw Error('USAGE');args=['project.'+args[1],...args.slice(2)];}
 const [op,...rest]=args,options={};let operand;
 const allowed={'project.list':[],'project.register':['code','name','subtitle'],launch:['waiver-reason'],guide:[],list:['project'],pull:['out'],publish:['review','base-rev','project','version','seq','rev'],resolve:['readback','ids','note','archive']}[op];if(!allowed)throw Error('USAGE');
 for(let i=0;i<rest.length;i++){
  const item=rest[i];
  if(item.startsWith('--')){const key=item.slice(2);if(!allowed.includes(key)||Object.hasOwn(options,key))throw Error('INVALID_OPTION');if(key==='archive')options[key]=true;else{if(rest[i+1]===undefined||rest[i+1].startsWith('--'))throw Error('MISSING_VALUE');options[key]=rest[++i];}}
  else if(operand===undefined)operand=item;else throw Error('DUPLICATE_OPERAND');
 }
 if(['pull','publish','resolve','launch'].includes(op)!==(operand!==undefined))throw Error('OPERAND_REQUIRED');
 const req={op};
 if(op==='project.register'){if(!options.code||!options.name?.trim()||!options.subtitle?.trim())throw Error('INVALID_PROJECT');req.project={code:options.code,name:options.name,subtitle:options.subtitle};}
 if(op==='launch'){if(!/^.+-V\d+\.\d+\.\d+-\d{3}$/.test(operand))throw Error('INVALID_IDENTITY');req.key=operand;if(options['waiver-reason']!==undefined){if(!options['waiver-reason'].trim())throw Error('INVALID_WAIVER');req.waiver_reason=options['waiver-reason'];}}
 if(op==='list'&&options.project)req.project=options.project;
 if(op==='pull'||op==='resolve'){parseCode(operand);req.code=operand;}
 if(op==='publish'){
  if(fs.statSync(operand).size>16777216)throw Error('DRAFT_LIMIT');
  try{req.draft=JSON.parse(fs.readFileSync(operand,'utf8'));}catch{throw Error('INVALID_JSON');}
  for(const w of [...(validate(req.draft,contract).warnings||[]),...publishLint(req.draft)])console.error('warning '+w.code+' '+w.path);
  for(const k of ['project','version','seq','rev'])if(options[k]!==undefined){if(req.draft[k]!==undefined&&req.draft[k]!==options[k])throw Error('OPTION_CONFLICT');req.draft[k]=options[k];}
  if(options.review){if(fs.statSync(options.review).size>65536)throw Error('REVIEW_LIMIT');req.review=JSON.parse(fs.readFileSync(options.review,'utf8'));} if(options['base-rev']!==undefined)req.baseRev=options['base-rev'];
 }
 if(op==='resolve'){if(!/^[1-9]\d*(?:,[1-9]\d*)*$/.test(options.ids||'')||!options.note?.trim())throw Error('INVALID_RESOLUTION');req.ids=options.ids.split(',').map(Number);req.note=options.note;if(options.readback)req.readback=options.readback;if(options.archive)req.archive=true;}
 return {req,out:options.out};
}
export function transport(c,req){
 const command='cd '+c.SPEC_REMOTE_DIR+' && docker exec -i '+c.SPEC_CONTAINER+' node scripts/spec-remote.mjs';
 const r=spawnSync('ssh',['-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','--',c.SPEC_SSH_TARGET,command],{input:JSON.stringify(req),encoding:'utf8',shell:false,windowsHide:true,timeout:req.op==='pull'?120000:30000,maxBuffer:20*1024*1024});
 let reply;try{reply=JSON.parse(r.stdout);}catch{throw Error('TRANSPORT_FAILED');}
 if(r.error||r.signal||![0,1].includes(r.status)||typeof reply.ok!=='boolean'||!Number.isInteger(reply.status)||typeof reply.latest_schema_version!=='string'||(r.status===0)!==reply.ok)throw Error('TRANSPORT_FAILED');
 return reply;
}
export function writePull(dir,data){
 const parent=path.dirname(path.resolve(dir));
 let at=path.parse(parent).root;
 for(const part of parent.slice(at.length).split(path.sep).filter(Boolean)){at=path.join(at,part);if(fs.existsSync(at)&&fs.lstatSync(at).isSymbolicLink())throw Error('OUTPUT_LINK');}
 fs.mkdirSync(dir,{recursive:false,mode:0o700});fs.writeFileSync(path.join(dir,'image-coordinates.txt'),coordinateText(data),{flag:'wx',mode:0o600});
 for(const [file,value] of [['draft.json',data.draft],['annotations.json',data.annotations]])fs.writeFileSync(path.join(dir,file),JSON.stringify(value,null,2),{flag:'wx',mode:0o600});
}
export function main(args=process.argv.slice(2)){
 if(args[0]==='check'){
  try{if(args.length<4||args.length>5)throw Error('USAGE: check before.json after.json annotations.json [handling.json]');const result=checkFiles(...args.slice(1));console.log(JSON.stringify(result));return result.ok?0:1;}catch(e){console.error(e.message);return 2;}
 }
 let parsed,c,cacheDir,cache;
 try{
  parsed=argsToRequest(args);
  const localPath=path.resolve('.spec-cli.local.json');
  const local=fs.existsSync(localPath)?JSON.parse(fs.readFileSync(localPath,'utf8')):{};
  c=connection(process.env,local);cacheDir=path.join(os.homedir(),'.spec-cli');cache=path.join(cacheDir,'schema-version.json');
 }catch(e){console.error(e.message);return 2;}
 try{
  const response=transport(c,parsed.req);let cached;
  try{cached=JSON.parse(fs.readFileSync(cache,'utf8')).schema_version;}catch{}
  if(newer(response.latest_schema_version,cached))console.error('规范已更新：请运行 guide 获取 '+response.latest_schema_version);
  if(response.ok){
   if(parsed.req.op==='guide'){fs.mkdirSync(cacheDir,{recursive:true,mode:0o700});const tmp=cache+'.'+randomUUID();fs.writeFileSync(tmp,JSON.stringify({schema_version:response.latest_schema_version}),{flag:'wx',mode:0o600});fs.renameSync(tmp,cache);}
   if(parsed.req.op==='pull')writePull(parsed.out||parsed.req.code,response.data);
   if(parsed.req.op==='publish')response.data.url=c.SPEC_PUBLIC_URL+'/review/'+response.data.full_code;
  }
  console.log(JSON.stringify(response));return response.ok?0:1;
 }catch{console.error('COMMUNICATION_FAILED');return 1;}
}
if(process.argv[1]===fileURLToPath(import.meta.url))process.exitCode=main();
