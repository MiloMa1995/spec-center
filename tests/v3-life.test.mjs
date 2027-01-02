import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {V3Store} from '../src/store-v3.mjs';
const content={blocks:[{id:'mock',chapter:'mock',text:'Synthetic'}],assets:[],metadata:[]};
const draft=(rev=1)=>({project:'MOCK',version:'V1.2.0',seq:'001',doc_type:'iteration',rev,title:'Synthetic',content});
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'mock-life-')),store=new V3Store(root);store.testConnections=[];t.after(()=>{for(const connection of store.testConnections)connection.close();store.close();fs.rmSync(root,{recursive:true,force:true});});store.registerProject({code:'MOCK',name:'Synthetic',subtitle:'Synthetic system'});return store;}
function note(s,r){return Number(s.run("INSERT INTO annotations(revision_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(?,1,'mock','mock','mock','text','{}','mock-owner','2027-01-02')",r).lastInsertRowid);}
test('R10 to R11 incorporation rolls back on failure; second connection rejects stale revision',t=>{
 const s=fixture(t);let row=s.publish(draft());for(let r=2;r<=10;r++)row=s.publish(draft(r),{expected_rev:r-1});
 const a=note(s,row.id),second=new V3Store(s.root);s.testConnections.push(second);
 s.db.exec("CREATE TRIGGER mock_failure BEFORE INSERT ON prd_revisions WHEN NEW.rev=11 BEGIN SELECT RAISE(ABORT,'MOCK_FAILURE'); END;");
 assert.throws(()=>s.publish(draft(11),{expected_rev:10,incorporated_ids:[a]}),/MOCK_FAILURE/);
 assert.equal(s.get('SELECT status FROM annotations WHERE id=?',a).status,'open');assert.equal(s.doc(row.id).is_frozen,0);
 s.db.exec('DROP TRIGGER mock_failure');const next=s.publish(draft(11),{expected_rev:10,incorporated_ids:[a]});
 assert.throws(()=>second.publish(draft(11),{expected_rev:10}),/REV_CONFLICT/);
 assert.equal(s.get('SELECT resolution_note FROM annotations WHERE id=?',a).resolution_note,'已纳入 R11');
 assert.equal(s.doc(row.id).is_frozen,1);assert.equal(s.getByCode('MOCK-V1.2.0-001@R10').id,row.id);
 assert.equal(s.listDocs({project:'MOCK'}).length,1);assert.equal(s.listDocs({project:'MOCK',all:true}).length,11);
 s.launch('MOCK-V1.2.0-001',{},'mock-owner');assert.equal(s.doc(next.id).is_frozen,1);
});
test('launch returns complete conflict list; waiver audit keeps open and cannot be reused',t=>{
 const s=fixture(t),row=s.publish(draft()),a=note(s,row.id);
 assert.throws(()=>s.launch('MOCK-V1.2.0-001',{},'mock-owner'),e=>e.code==='OPEN_NOTES_ON_LAUNCH'&&e.notes.length===1&&e.notes[0].id===a&&e.status===409);
 assert.throws(()=>s.launch('MOCK-V1.2.0-001',{waiver_reason:' '},'mock-owner'),/INVALID_WAIVER/);
 s.launch('MOCK-V1.2.0-001',{waiver_reason:'Synthetic waiver'},'mock-owner');
 assert.equal(s.get('SELECT note_ids_json FROM launch_waivers').note_ids_json,JSON.stringify([a]));
 assert.equal(s.get('SELECT status FROM annotations WHERE id=?',a).status,'open');
 assert.throws(()=>s.launch('MOCK-V1.2.0-001',{},'mock-owner'),/INVALID_STATUS/);
 assert.throws(()=>s.publish(draft(2),{expected_rev:1}),/FROZEN_REVISION/);
});
test('baseline aliases, replacement rollback, same source closure only after launched iteration',t=>{
 const s=fixture(t),base={...draft(),doc_type:'baseline',seq:null,code_sha:'abcdef0'};
 const row=s.publish(base),a=note(s,row.id);
 assert.equal(s.getByCode('MOCK-V1.2.0-999@R1').id,row.id);assert.equal(s.getByCode('MOCK-V1.2.0-baseline@R1').id,row.id);
 const sourced={...content,metadata:['SPEC_SOURCE_V1:MOCK-V1.2.0-999@R1:'+a]};
 s.publish({...draft(),content:sourced});s.launch('MOCK-V1.2.0-001',{},'mock-owner');
 s.db.exec("CREATE TRIGGER mock_failure BEFORE INSERT ON prd_revisions WHEN NEW.prd_id<>1 AND NEW.prd_id<>2 BEGIN SELECT RAISE(ABORT,'MOCK_FAILURE'); END;");
 assert.throws(()=>s.publish({...base,version:'V1.3.0',content:sourced}),/MOCK_FAILURE/);
 assert.equal(s.doc(row.id).status,'online');assert.equal(s.doc(row.id).is_frozen,0);
 s.db.exec('DROP TRIGGER mock_failure');const next=s.publish({...base,version:'V1.3.0',content:sourced});
 assert.equal(s.doc(row.id).status,'superseded');assert.equal(s.doc(row.id).is_frozen,1);
 assert.equal(s.doc(next.id).is_frozen,0);assert.equal(s.get('SELECT status FROM annotations WHERE id=?',a).status,'open');
 assert.equal(s.get('SELECT target_revision_id FROM source_closures WHERE annotation_id=?',a).target_revision_id,next.id);
 assert(!Object.hasOwn(s.listDocs({project:'MOCK'})[0],'doc_path'));
});
test('unregistered project and bad identity publish without database or document writes',t=>{
 const s=fixture(t),files=fs.readdirSync(s.file('docs'));
 assert.throws(()=>s.publish({...draft(),project:'UNKNOWN'}),/PROJECT_NOT_REGISTERED/);
 assert.throws(()=>s.publish({...draft(),version:'V1.2'}),/INVALID_IDENTITY/);
 assert.deepEqual(fs.readdirSync(s.file('docs')),files);assert.equal(s.get('SELECT count(*) n FROM prds').n,0);
});
test('online replacement baseline can revise inherited superseded sources without broadening access',t=>{
 const s=fixture(t),base={...draft(),doc_type:'baseline',seq:null,code_sha:'abcdef0'};
 // reviewer steps 1-3: original baseline, launched iteration, then its replacement.
 const original=s.publish(base),a=note(s,original.id);
 const unrelated=Number(s.run("INSERT INTO annotations(revision_id,num,chapter,quote,comment,kind,anchor_json,owner_sub,created_at) VALUES(?,2,'mock','mock','unrelated','text','{}','mock-owner','2027-01-02')",original.id).lastInsertRowid);
 const sourced={...content,metadata:['SPEC_SOURCE_V1:MOCK-V1.2.0-999@R1:'+a]};
 s.publish({...draft(),content:sourced});
 assert.throws(()=>s.resolve({ids:[a],resolution_note:'premature'},{archive:false}),e=>e.code==='SOURCE_NOT_LAUNCHED');
 s.launch('MOCK-V1.2.0-001',{},'mock-owner');
 const replacement={...base,version:'V1.3.0',content:sourced},r1=s.publish(replacement);
 assert.equal(s.doc(original.id).status,'superseded');
 const audit={...s.get('SELECT * FROM source_closures WHERE annotation_id=?',a)};
 // Step 5 remains a conflict: existing provenance cannot be removed.
 assert.throws(()=>s.publish({...replacement,rev:2,content},{expected_rev:1}),e=>e.code==='SOURCE_INHERITANCE_REQUIRED');
 // A different annotation from the same old baseline is not inherited provenance.
 assert.throws(()=>s.publish({...replacement,rev:2,content:{...content,metadata:['SPEC_SOURCE_V1:MOCK-V1.2.0-999@R1:'+a+','+unrelated]}},{expected_rev:1}),e=>e.code==='INVALID_SOURCE');
 s.registerProject({code:'OTHER',name:'Synthetic other',subtitle:'Synthetic other system'});
 const other=s.publish({...base,project:'OTHER'}),otherNote=note(s,other.id);
 assert.throws(()=>s.publish({...replacement,rev:2,content:{...content,metadata:[...sourced.metadata,'SPEC_SOURCE_V1:OTHER-V1.2.0-999@R1:'+otherNote]}},{expected_rev:1}),e=>e.code==='INVALID_SOURCE');
 // Iterations and new baseline identities cannot reuse a superseded source.
 assert.throws(()=>s.publish({...draft(),version:'V1.4.0',content:sourced}),e=>e.code==='INVALID_SOURCE');
 assert.throws(()=>s.publish({...replacement,version:'V1.4.0'}),e=>e.code==='INVALID_SOURCE');
 // Step 4 now succeeds; R3 also proves provenance is inherited per revision.
 const r2=s.publish({...replacement,rev:2},{expected_rev:1});
 const r3=s.publish({...replacement,rev:3},{expected_rev:2});
 for(const r of [r1,r2,r3])assert.equal(s.get('SELECT annotation_id FROM source_links WHERE target_revision_id=?',r.id).annotation_id,a);
 assert.deepEqual({...s.get('SELECT * FROM source_closures WHERE annotation_id=?',a)},audit);
 assert.equal(s.doc(r1.id).is_frozen,1);assert.equal(s.doc(r2.id).is_frozen,1);assert.equal(s.doc(r3.id).is_frozen,0);
 assert.equal(s.get('SELECT status FROM annotations WHERE id=?',a).status,'open');
 assert.equal(s.get('SELECT status FROM annotations WHERE id=?',unrelated).status,'open');
 assert.equal(s.get('SELECT count(*) n FROM prd_revisions WHERE prd_id=?',r1.prd_id).n,3);
});
