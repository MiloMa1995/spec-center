import {Store} from '../src/store.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';
let size=0;const parts=[];
try{
 for await(const chunk of process.stdin){size+=chunk.length;if(size>17*1024*1024)throw Error('LIMIT');parts.push(chunk);}
 const req=JSON.parse(Buffer.concat(parts));const store=new Store(process.env.DATA_DIR||'data',{cleanup:false});
 try{const response=dispatch(store,req);process.stdout.write(JSON.stringify(response));process.exitCode=response.ok?0:1;}finally{store.close();}
}catch{process.stdout.write(JSON.stringify({ok:false,status:400,latest_schema_version:contract.schema_version,error:{code:'INVALID_REQUEST'}}));process.exitCode=1;}