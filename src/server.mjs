import {sourceDestinations} from './spec-sources.mjs';
import {V3Store,parseV3Code} from './store-v3.mjs';
import {favicon} from './favicon.mjs'; import {parseCode} from './identity.mjs'; import {contract} from './spec-service.mjs';
import http from 'node:http';import fs from 'node:fs';import {fileURLToPath} from 'node:url';import {Store,fail,fields,text,id,publicAnn,sha} from './store.mjs';import {config,auth} from './auth.mjs';
const pub=fileURLToPath(new URL('../public/',import.meta.url));
export const csp="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
async function body(req){if(req.headers['content-type']!=='application/json')fail(400,'JSON_REQUIRED');let size=0,parts=[];for await(const p of req){size+=p.length;if(size>65536)fail(413,'BODY_LIMIT');parts.push(p);}try{return JSON.parse(Buffer.concat(parts));}catch{fail(400,'INVALID_JSON');}}
export function createApp(c,store,verify){const authenticate=auth(c,verify),limits=new Map(),v3=store instanceof V3Store;
 const server=http.createServer(async(req,res)=>{res.setHeader('Content-Security-Policy',csp);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
 const send=(status,data,type='application/json')=>{res.writeHead(status,{'Content-Type':type});res.end(status===204?undefined:type==='application/json'?JSON.stringify(data?.data!==undefined||data?.error?{...data,latest_schema_version:contract.schema_version}:data):data);};
 try{
 if(!req.url.startsWith('/')||/[\\%]/.test(req.url.split('?')[0])||req.url.includes('..')||req.headers['x-http-method-override'])fail(400,'INVALID_PATH');
 const u=new URL(req.url,'http://localhost'),p=u.pathname,m=req.method;
 const expected=new URL(c.origin).host;if(req.headers.host!==expected)fail(403,'HOST_FORBIDDEN');
 if(p==='/healthz'&&m==='GET'){try{store.get('SELECT 1');send(200,{ok:true,status:'ready',db:'ok'});}catch{send(503,{ok:false,status:'unavailable',db:'error'});}return;}
 const ai=p.startsWith('/api/ai/');if(ai)fail(403,'REMOTE_AI_DISABLED');const owner=await authenticate(req,ai),write=!['GET','HEAD'].includes(m);
 if(write){if(!ai&&req.headers.origin!==c.origin)fail(403,'ORIGIN_FORBIDDEN');const minute=Math.floor(Date.now()/60000);for(const key of ['ip:'+req.socket.remoteAddress,'owner:'+owner]){let l=limits.get(key);if(!l||l.minute!==minute){l={minute,n:0};limits.set(key,l);}if(++l.n>60)fail(429,'WRITE_LIMIT');}if(limits.size>10000)for(const [k,v] of limits)if(v.minute<minute)limits.delete(k);}
 let data,status=200;
 if(ai){
 if(p==='/api/ai/annotations'&&m==='GET'){const {project,version,status:state}=Object.fromEntries(u.searchParams);if(!project||!version||state!=='open')fail(400,'FILTER_REQUIRED');const d=store.get('SELECT id FROM prd_docs WHERE project_code=? AND version=? AND is_archived=0',project,version);data=d?store.all("SELECT * FROM annotations WHERE doc_id=? AND status='open' ORDER BY num",d.id).map(publicAnn):[];}
 else if(p==='/api/ai/annotations/resolve'&&m==='POST')data=store.resolve(await body(req));else fail(403,'AI_ROUTE_FORBIDDEN');
 }else if(v3&&p==='/api/docs/by-code'&&m==='GET')data=store.detail(store.getByCode(u.searchParams.get('code')).id);
 else if(v3&&p==='/api/docs'&&m==='GET')data=store.listDocs(Object.fromEntries(u.searchParams));
 else if(v3&&/^\/api\/docs\/[1-9]\d*\/status$/.test(p)&&m==='PATCH'){
  const b=await body(req);fields(b,['status','waiver_reason']);if(b.status!=='launched')fail(422,'INVALID_STATUS');
  data=store.launch(store.doc(Number(p.split('/')[3])).spec_key,{waiver_reason:b.waiver_reason},owner);
 }
 else if(v3&&/^\/api\/docs\/[1-9]\d*$/.test(p)&&m==='GET')data=store.detail(p.split('/')[3]);
 else if(v3&&p==='/api/archives'&&m==='GET'){
  if(u.searchParams.has('doc_id')){
   const row=store.get('SELECT * FROM archive_exports WHERE revision_id=?',id(u.searchParams.get('doc_id')));if(!row)fail(404,'NOT_FOUND');
   const format=u.searchParams.get('format');if(format){if(!['json','md'].includes(format))fail(400,'INVALID_FORMAT');res.setHeader('Content-Disposition','attachment; filename="annotations.'+format+'"');send(200,store.exportBytes(row,format),format==='json'?'application/octet-stream':'text/markdown; charset=utf-8');return;}
   data=JSON.parse(store.exportBytes(row,'json'));
  }else data=store.all('SELECT r.id,p.project_code,p.version,p.title,e.created_at,e.json_sha256,e.md_sha256 FROM archive_exports e JOIN prd_revisions r ON r.id=e.revision_id JOIN prds p ON p.id=r.prd_id');
 }
 else if(v3&&p.startsWith('/assets/')&&m==='GET'){
  let found;for(const d of store.all('SELECT * FROM prd_revisions')){found=store.content(d).assets.find(a=>a.url===p);if(found)break;}
  if(!found)fail(404,'NOT_FOUND');const bytes=fs.readFileSync(store.file(p.slice(1)));if(sha(bytes)!==found.hash)fail(503,'ASSET_INTEGRITY');send(200,bytes,found.mime);return;
 }
 else if(v3&&p.startsWith('/review/')&&m==='GET'){
  parseV3Code(p.slice(8));store.getByCode(p.slice(8));send(200,fs.readFileSync(pub+'index.html'),'text/html; charset=utf-8');return;
 }
 else if(p==='/api/config'&&m==='GET')data={app_name:c.appName||'Spec Center',cli_name:c.cliName||'spec-cli'};
 else if(p==='/api/docs/by-code'&&m==='GET'){parseCode(u.searchParams.get('code'));const d=store.get('SELECT id FROM prd_docs WHERE full_code=?',u.searchParams.get('code'));if(!d)fail(404,'NOT_FOUND');data=store.detail(d.id);data.destinations=sourceDestinations(store,data);}
 else if(p==='/api/projects'&&m==='GET')data=store.all("SELECT p.*,COALESCE(f.subtitle,'') subtitle FROM projects p LEFT JOIN project_profiles f USING(project_code) ORDER BY project_code").map(p=>({...p,versions:store.all('SELECT version,title,summary FROM project_versions WHERE project_code=?',p.project_code)}));
 else if(p==='/api/docs'&&m==='GET'){const filter=[],values=[];for(const [key,column] of [['project','project_code'],['version','version'],['status','status']])if(u.searchParams.has(key)){filter.push(column+'=?');values.push(u.searchParams.get(key));}data=store.all('SELECT id,project_code,version,title,status,imported_at,full_code,rev,spec_key,(SELECT COUNT(*) FROM annotations a WHERE a.doc_id=prd_docs.id AND a.status=\'open\') open_count FROM prd_docs WHERE '+(u.searchParams.get('all')==='1'?'1=1':'is_archived=0')+(filter.length?' AND '+filter.join(' AND '):'')+' ORDER BY id DESC',...values).map(d=>{const c=store.content(store.doc(d.id,true));return {...d,doc_type:d.spec_key.endsWith('-999')?'baseline':'iteration',seq:d.spec_key.slice(-3),status:d.spec_key.endsWith('-999')?(d.status==='launched'?'online':'superseded'):(d.status==='launched'?'launched':'in_progress'),summary:(c.intro||c.blocks?.[0]?.text||'').split(/[。！？\n]/)[0].slice(0,180)};});}
 else if(/^\/projects\/[A-Z][A-Z0-9_-]*$/.test(p)&&m==='GET'){send(200,fs.readFileSync(pub+'index.html'),'text/html; charset=utf-8');return;}
 else if(p==='/api/preferences'&&m==='GET'){const pref=store.get('SELECT collapsed,drawer_width FROM preferences WHERE owner_sub=?',owner);data={collapsed:!!pref?.collapsed,drawer_width:pref?.drawer_width??410};}
 else if(p==='/api/preferences'&&m==='PATCH'){const b=await body(req);fields(b,['collapsed','drawer_width']);if(!Object.keys(b).length||('collapsed' in b&&typeof b.collapsed!=='boolean')||('drawer_width' in b&&(!Number.isSafeInteger(b.drawer_width)||b.drawer_width<410||b.drawer_width>10000)))fail(400,'INVALID_PREFERENCE');store.tx(()=>{store.run('INSERT OR IGNORE INTO preferences(owner_sub,collapsed) VALUES(?,0)',owner);if('collapsed' in b)store.run('UPDATE preferences SET collapsed=? WHERE owner_sub=?',Number(b.collapsed),owner);if('drawer_width' in b)store.run('UPDATE preferences SET drawer_width=? WHERE owner_sub=?',b.drawer_width,owner);});data=b;}
 else if(/^\/api\/docs\/[1-9]\d*$/.test(p)&&m==='GET'){data=store.detail(p.split('/')[3]);data.destinations=sourceDestinations(store,data);}
 else if(/^\/api\/docs\/[1-9]\d*\/annotations$/.test(p)&&m==='POST'){data=store.add(p.split('/')[3],await body(req),owner);status=201;}
 else if(/^\/api\/annotations\/[1-9]\d*$/.test(p)&&['PATCH','DELETE'].includes(m)){data=store.edit(p.split('/')[3],m==='PATCH'?await body(req):null,owner,m==='DELETE');if(m==='DELETE')status=204;}
 else if(/^\/api\/docs\/[1-9]\d*\/status$/.test(p)&&m==='PATCH'){const b=await body(req);fields(b,['status']);if(!['pending_review','approved','launched'].includes(b.status))fail(400,'INVALID_STATUS');data=store.tx(()=>{const d=store.doc(p.split('/')[3]);store.run('UPDATE prd_docs SET status=? WHERE id=?',b.status,d.id);return {status:b.status};});}
 else if(/^\/api\/docs\/[1-9]\d*\/archive$/.test(p)&&m==='POST'){fields(await body(req),[]);const a=store.archive(p.split('/')[3]);data={doc_id:a.doc_id,json_sha256:a.json_sha256,md_sha256:a.md_sha256};}
 else if(p==='/api/archives'&&m==='GET'){if(u.searchParams.has('doc_id')){const row=store.get('SELECT * FROM archive_exports WHERE doc_id=?',id(u.searchParams.get('doc_id')));if(!row)fail(404,'NOT_FOUND');const format=u.searchParams.get('format');if(format){if(!['json','md'].includes(format))fail(400,'INVALID_FORMAT');res.setHeader('Content-Disposition','attachment; filename="annotations.'+format+'"');send(200,store.exportBytes(row,format),format==='json'?'application/octet-stream':'text/markdown; charset=utf-8');return;}data=JSON.parse(store.exportBytes(row,'json'));}else data=store.all('SELECT d.id,d.project_code,d.version,d.title,e.created_at,e.json_sha256,e.md_sha256 FROM archive_exports e JOIN prd_docs d ON e.doc_id=d.id');}
 else if(p.startsWith('/assets/')&&m==='GET'){let found;for(const d of store.all('SELECT * FROM prd_docs')){found=store.content(d).assets.find(a=>a.url===p);if(found)break;}if(!found)fail(404,'NOT_FOUND');const bytes=fs.readFileSync(store.file(p.slice(1)));if(sha(bytes)!==found.hash)fail(503,'ASSET_INTEGRITY');send(200,bytes,found.mime);return;}
 else if(p==='/favicon.ico'&&m==='GET'){send(200,favicon(c.faviconPath||process.env.FAVICON_PATH),'image/x-icon');return;}
 else if(p==='/review'&&m==='GET'&&u.searchParams.has('id')){const d=store.doc(u.searchParams.get('id'),true);res.writeHead(302,{Location:'/review/'+d.full_code});res.end();return;}
 else if(p.startsWith('/review/')&&m==='GET'){parseCode(p.slice(8));if(!store.get('SELECT 1 FROM prd_docs WHERE full_code=?',p.slice(8)))fail(404,'NOT_FOUND');send(200,fs.readFileSync(pub+'index.html'),'text/html; charset=utf-8');return;}
 else if(m==='GET'&&['/','/archives','/review','/app.js','/project-pages.js','/lightbox.js','/image-notes.js','/annotations.js','/versions.js','/review-resources.js','/handoff.js','/revision-diff.js','/style.css','/projects.css'].includes(p)){const file=/\.(js|css)$/.test(p)?p.slice(1):'index.html';send(200,fs.readFileSync(pub+file),file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');return;}
 else fail(p.startsWith('/api/')?405:404,'ROUTE_FORBIDDEN');
 send(status,{data});
 }catch(e){send(e.status||(/busy|locked/i.test(e.message)?503:500),{error:{code:e.code&&e.status?e.code:'REQUEST_FAILED',...(e.notes?{notes:e.notes}:{})}});}
 });
 server.requestTimeout=10000;server.headersTimeout=10000;return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const c=config();if(c.mode==='local_dev')console.warn('WARNING: local_dev loopback only. Non-sensitive example data only.');const s=new V3Store(process.env.DATA_DIR||'data');const server=createApp(c,s);server.listen(c.port,c.host,()=>console.log('Spec Center ready'));for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{s.close();process.exit(0);}));}
