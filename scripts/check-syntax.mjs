import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
let count=0;
function check(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())check(file);else if(/\.(?:js|mjs|cjs)$/.test(file)){const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit',windowsHide:true});if(result.status!==0)process.exit(result.status||1);count++;}}}
for(const dir of ['src','scripts','public','tests'])check(dir);
console.log('syntax: PASS ('+count+' files)');
