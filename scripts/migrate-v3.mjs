import fs from 'node:fs';
import {migrateV3} from '../src/migration-v3.mjs';
const args=process.argv.slice(2),allowed=new Set(['--db','--backup','--baseline-map']);
try{
 if(args.length%2||args.some((value,i)=>i%2===0&&!allowed.has(value))||new Set(args.filter((_,i)=>i%2===0)).size!==args.length/2)throw Error('INVALID_ARGUMENTS');
 const options=Object.fromEntries(args.reduce((rows,value,i)=>i%2===0?[...rows,[value.slice(2),args[i+1]]]:rows,[]));
 if(!options.db||!options.backup)throw Error('EXPLICIT_PATHS_REQUIRED');
 const baselineMap=options['baseline-map']?JSON.parse(fs.readFileSync(options['baseline-map'],'utf8')):{};
 console.log(JSON.stringify({ok:true,data:migrateV3({db:options.db,backup:options.backup,baselineMap})}));
}catch(e){console.error(JSON.stringify({ok:false,error:{code:/^[A-Z][A-Z0-9_]+$/.test(e.code||e.message)?e.code||e.message:'MIGRATION_FAILED'}}));process.exitCode=1;}
