import {Store} from '../src/store.mjs';import {refreshPrd} from '../src/importer.mjs';
const [source,project,version,title,name=project]=process.argv.slice(2);
if(!source||!project||!version||!title){console.error('Usage: node scripts/refresh-prd.mjs source project version title [name]');process.exit(1);}
const s=new Store(process.env.DATA_DIR||'data');try{console.log(JSON.stringify(refreshPrd(s,source,{project,version,title,name})));}catch(e){console.error(e.code||'REFRESH_FAILED');process.exitCode=1;}finally{s.close();}