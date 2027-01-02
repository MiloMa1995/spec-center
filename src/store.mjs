import {migrate} from './migration.mjs';
import {V3Store} from './store-v3.mjs';
import {migrateProjectVersions} from './project-versions.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
export const sha = x => createHash('sha256').update(x).digest('hex');
export const now = () => new Date().toISOString();
export function fail(status,code){throw Object.assign(new Error(code),{status,code});}
export function fields(o,keys){if(!o||Array.isArray(o)||typeof o!=='object'||Object.keys(o).some(k=>!keys.includes(k)))fail(400,'INVALID_FIELDS');}
export function text(v,max=4000){if(typeof v!=='string'||!v.trim()||v.length>max)fail(400,'INVALID_TEXT');return v;}
export function id(v){if(!/^[1-9][0-9]*$/.test(String(v))||!Number.isSafeInteger(Number(v)))fail(400,'INVALID_ID');return Number(v);}
export const publicAnn = a => {const {owner_sub,...safe}=a;return {...safe,anchor_json:JSON.parse(a.anchor_json)};};
export function writeFile(file,bytes){const fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
export class Store {
 constructor(root,{cleanup=true}={}){this.root=path.resolve(root);
 const existing=path.join(this.root,'spec.db');if(fs.existsSync(existing)){const probe=new DatabaseSync(existing,{readOnly:true});let version;try{version=probe.prepare('PRAGMA user_version').get().user_version;}finally{probe.close();}if(version===3)return new V3Store(root);}
 fs.mkdirSync(this.root,{recursive:true});for(const p of ['assets','docs','archives','quarantine'])fs.mkdirSync(this.file(p),{recursive:true});
 this.db=new DatabaseSync(this.file('spec.db'));this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1000; PRAGMA synchronous=FULL;');
 const v=this.db.prepare('SELECT sqlite_version() v').get().v;
 if(v.split('.').map(Number).reduce((a,n)=>a*1000+n,0)<3051003)throw new Error('SQLITE_VERSION_UNSUPPORTED');
 if(this.db.prepare('PRAGMA journal_mode=WAL').get().journal_mode!=='wal')throw new Error('WAL_REQUIRED');
 try{migrate(this.db,this.root);}catch(e){this.db.close();throw e;}
 if(!this.db.prepare('PRAGMA table_info(preferences)').all().some(c=>c.name==='drawer_width'))this.db.exec('ALTER TABLE preferences ADD COLUMN drawer_width INTEGER CHECK(drawer_width BETWEEN 410 AND 10000)');
 migrateProjectVersions(this);
 if(cleanup)try{this.tx(()=>{
 const known=new Set(this.all('SELECT sync_path FROM archive_exports').map(r=>r.sync_path));
 for(const n of fs.readdirSync(this.file('archives'))){const rel='archives/'+n;if(!known.has(rel))fs.renameSync(this.file(rel),this.file('quarantine/'+randomUUID()));}
 });}catch(e){this.db.close();throw e;}
 }
 file(rel){const p=path.resolve(this.root,rel);if(!p.startsWith(this.root+path.sep))throw new Error('PATH_BOUNDARY');return p;}
 get(sql,...args){return this.db.prepare(sql).get(...args);}
 all(sql,...args){return this.db.prepare(sql).all(...args);}
 run(sql,...args){return this.db.prepare(sql).run(...args);}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 doc(docId,archived=false){const d=this.get('SELECT * FROM prd_docs WHERE id=?',id(docId));if(!d)fail(404,'NOT_FOUND');if(d.is_archived&&!archived)fail(409,'ARCHIVED');return d;}
 content(d){return JSON.parse(fs.readFileSync(this.file(d.doc_path),'utf8'));}
 annotations(docId){return this.all('SELECT * FROM annotations WHERE doc_id=? ORDER BY num',docId).map(publicAnn);}
 detail(docId){const d=this.doc(docId,true);const {doc_path,...safe}=d;return {...safe,content:this.content(d),annotations:this.annotations(d.id)};}
 add(docId,b,owner){fields(b,['chapter','quote','comment','kind','anchor_json']);text(b.chapter,500);text(b.comment);if(typeof b.quote!=='string'||b.quote.length>10000)fail(400,'INVALID_QUOTE');
 return this.tx(()=>{const d=this.doc(docId),c=this.content(d),a=b.anchor_json;fields(a,b.kind==='text'?['block','start','end']:['block','hash','x','y','w','h']);const block=c.blocks.find(x=>x.id===a.block);if(!block)fail(400,'INVALID_ANCHOR');
 if(b.kind==='text'){if(!Number.isInteger(a.start)||!Number.isInteger(a.end)||a.start<0||a.end<=a.start||a.end>block.text.length||block.text.slice(a.start,a.end)!==b.quote)fail(400,'INVALID_ANCHOR');}
 else if(b.kind==='image'){if((a.w!==undefined||a.h!==undefined)&&(!['w','h'].every(k=>Number.isFinite(a[k])&&a[k]>0&&a[k]<=1)||a.x+a.w>1||a.y+a.h>1))fail(400,'INVALID_ANCHOR');if(!c.assets.some(x=>x.hash===a.hash)||!(block.images?.includes(a.hash)||c.sections?.some(s=>s.cards?.some(card=>card.block===block.id)&&s.tabs?.some(t=>t.hash===a.hash)))||!['x','y'].every(k=>Number.isFinite(a[k])&&a[k]>=0&&a[k]<=1))fail(400,'INVALID_ANCHOR');}
 else fail(400,'INVALID_KIND');
 const r=this.run('INSERT INTO annotations(doc_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(?,?,?,?,?,?,?,?,?)',d.id,d.next_num,b.chapter,b.quote,b.comment,b.kind,JSON.stringify(a),owner,now());this.run('UPDATE prd_docs SET next_num=next_num+1 WHERE id=?',d.id);return publicAnn(this.get('SELECT * FROM annotations WHERE id=?',r.lastInsertRowid));});
 }
 edit(annId,b,owner,remove=false){return this.tx(()=>{const a=this.get('SELECT * FROM annotations WHERE id=?',id(annId));if(!a)fail(404,'NOT_FOUND');this.doc(a.doc_id);if(a.owner_sub!==owner)fail(403,'NOT_OWNER');if(a.status!=='open')fail(409,'NOT_OPEN');if(remove){this.run('DELETE FROM annotations WHERE id=?',a.id);return null;}fields(b,['comment']);this.run('UPDATE annotations SET comment=? WHERE id=?',text(b.comment),a.id);return publicAnn(this.get('SELECT * FROM annotations WHERE id=?',a.id));});}
 resolve(b,{code,archive=true}={}){fields(b,['ids','resolution_note']);text(b.resolution_note);if(typeof archive!=='boolean')fail(400,'INVALID_RESOLUTION');if(!Array.isArray(b.ids)||b.ids.length<1||b.ids.length>100||new Set(b.ids).size!==b.ids.length||b.ids.some(n=>!Number.isSafeInteger(n)||n<1))fail(400,'INVALID_IDS');
 return this.tx(()=>{
  const expected=code===undefined?null:this.get('SELECT * FROM prd_docs WHERE full_code=?',code);if(code!==undefined&&!expected)fail(404,'NOT_FOUND');
  const rows=b.ids.map(n=>this.get('SELECT * FROM annotations WHERE id=?',n));
  if(rows.some(r=>!r)||new Set(rows.map(r=>r.doc_id)).size!==1||(expected&&rows.some(r=>r.doc_id!==expected.id)))fail(409,'BATCH_CONFLICT');
  const d=this.doc(rows[0].doc_id,true);
  if(rows.some(r=>r.status!=='open'&&(!['resolved','archived'].includes(r.status)||r.resolution_note!==b.resolution_note)))fail(409,'RESOLUTION_CONFLICT');
  if(d.is_archived&&rows.some(r=>r.status!=='archived'))fail(409,'ARCHIVED');
  let updated=0;for(const r of rows)if(r.status==='open'){this.run("UPDATE annotations SET status='resolved',resolution_note=?,resolved_at=? WHERE id=?",b.resolution_note,now(),r.id);updated++;}
  const result={id:d.id,updated,unchanged:rows.length-updated};
  // The writer lock covers resolution, the final open count, and snapshot publication.
  if(archive&&!this.get("SELECT COUNT(*) n FROM annotations WHERE doc_id=? AND status='open'",d.id).n)result.archive=this.#archiveLocked(d.id,true);
  return {...result,archived:!!result.archive};
 });
 }
 archive(docId,requireClosed=false){return this.tx(()=>this.#archiveLocked(docId,requireClosed));}
 #archiveLocked(docId,requireClosed=false){if(requireClosed&&this.get("SELECT COUNT(*) n FROM annotations WHERE doc_id=? AND status='open'",id(docId)).n)fail(409,'OPEN_REMAINING');const existing=this.get('SELECT * FROM archive_exports WHERE doc_id=?',id(docId));if(existing){this.exportBytes(existing,'json');this.exportBytes(existing,'md');return existing;}
 const d=this.doc(docId),snapshot={doc:{id:d.id,project_code:d.project_code,version:d.version,title:d.title},annotations:this.annotations(d.id)};
 const json=JSON.stringify(snapshot,null,2),md='# PRD archive\n\n'+[d.title,...snapshot.annotations.flatMap(a=>[String(a.num),a.chapter,a.quote,a.comment,a.status,a.resolution_note||'',JSON.stringify(a.anchor_json)])].map(s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r\n?/g,'\n').split('\n').map(l=>'    '+l).join('\n')).join('\n\n');
 const temp='archives/.pending-'+randomUUID(),dir='archives/'+d.id+'-'+randomUUID();fs.mkdirSync(this.file(temp));writeFile(this.file(temp+'/annotations.json'),json);writeFile(this.file(temp+'/annotations.md'),md);
 if(sha(fs.readFileSync(this.file(temp+'/annotations.json')))!==sha(json)||sha(fs.readFileSync(this.file(temp+'/annotations.md')))!==sha(md))throw new Error('EXPORT_HASH');
 fs.renameSync(this.file(temp),this.file(dir));const date=now();this.run('INSERT INTO archive_exports(doc_id,json_path,md_path,json_sha256,md_sha256,sync_path,created_at) VALUES(?,?,?,?,?,?,?)',d.id,dir+'/annotations.json',dir+'/annotations.md',sha(json),sha(md),dir,date);
 this.run("UPDATE annotations SET status='archived' WHERE doc_id=?",d.id);this.run('UPDATE prd_docs SET is_archived=1 WHERE id=?',d.id);return this.get('SELECT * FROM archive_exports WHERE doc_id=?',d.id);}
 exportBytes(row,format){const f=format==='md'?'md':'json';try{const b=fs.readFileSync(this.file(row[f+'_path']));if(sha(b)!==row[f+'_sha256'])fail(503,'ARCHIVE_INTEGRITY');return b;}catch{fail(503,'ARCHIVE_INTEGRITY');}}
 close(){this.db.close();}
}
