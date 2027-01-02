import fs from 'node:fs';
import {parseCode} from '../src/identity.mjs';
import {checkRevision} from '../public/revision-diff.js';

// Offline only: no connection configuration, credentials, or remote actions.
export function checkFiles(before,after,annotations,handling){
 const read=file=>{if(fs.statSync(file).size>16777216)throw Error('INPUT_LIMIT');return JSON.parse(fs.readFileSync(file,'utf8'));};
 const a=read(before),b=read(after),notes=read(annotations),actions=handling?read(handling):[];
 const code=d=>parseCode(`${d.project}-${d.version}-${d.seq}@${d.rev}`);
 const x=code(a),y=code(b);
 if(x.spec_key!==y.spec_key||y.rev!==x.rev+1)throw Error('ADJACENT_SPEC_REQUIRED');
 if(!Array.isArray(notes)||!Array.isArray(actions))throw Error('ARRAY_REQUIRED');
 return checkRevision(a.content,b.content,notes,actions);
}
