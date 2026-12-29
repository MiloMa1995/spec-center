import {Store} from '../src/store.mjs';import {importPrd} from '../src/importer.mjs';
const [source,project,version,title,name=project]=process.argv.slice(2);if(!source||!project||!version||!title){console.error('Usage: npm run import -- source project version title [project-name]');process.exit(1);}
const s=new Store(process.env.DATA_DIR||'data');try{console.log(JSON.stringify(importPrd(s,source,{project,version,title,name})));}catch(e){console.error(e.code||'IMPORT_FAILED');process.exitCode=1;}finally{s.close();}
