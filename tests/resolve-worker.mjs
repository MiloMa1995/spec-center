import {Store} from '../src/store.mjs';
import {dispatch} from '../src/spec-service.mjs';
const store=new Store(process.argv[2],{cleanup:false});
process.send('ready');
process.once('message',req=>{const result=dispatch(store,{op:'resolve',...req,note:'fixed'});store.close();process.send(result,()=>process.disconnect());});
