import {Store} from '../src/store.mjs';
import {dispatch} from '../src/spec-service.mjs';
const store=new Store(process.argv[2]);
process.send('ready');
process.on('message',draft=>{const result=dispatch(store,{op:'publish',draft,baseRev:'R1'});store.close();process.send(result,()=>process.exit(0));});