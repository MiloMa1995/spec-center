import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fixture} from './helpers.mjs';
import {browser} from './browser.mjs';
import {contract,dispatch} from '../src/spec-service.mjs';
import {dimensions,coordinateText} from '../scripts/image-coordinates.mjs';
test('VP8 and VP8L dimensions produce original pixel coordinates and reject truncation',()=>{
 for(const kind of ['VP8 ','VP8L']){
  const b=Buffer.alloc(30);b.write('RIFF');b.write('WEBP',8);b.write(kind,12);
  if(kind==='VP8 '){b.set([0x9d,1,0x2a],23);b.writeUInt16LE(800|0x4000,26);b.writeUInt16LE(600|0x8000,28);}else{b[20]=0x2f;b.writeUInt32LE((799|(599<<14))>>>0,21);}
  const data='data:image/webp;base64,'+b.toString('base64');assert.deepEqual(dimensions(data),[800,600]);
  assert.equal(dimensions('data:image/webp;base64,'+b.subarray(0,24).toString('base64')),null);
  const text=coordinateText({draft:{content:{assets:[{hash:'mock-webp',data}]}},annotations:[{kind:'image',num:1,anchor_json:{hash:'mock-webp',x:.25,y:.5,w:.5,h:.25}}]});
  assert.match(text,/x:200px/);assert.match(text,/y:300px/);assert.match(text,/w:400px/);assert.match(text,/h:150px/);
 }
});
test('non-first focus.tab binds outer and lightbox notes to the correct block and drawer restores regions',async t=>{
 const f=await fixture(t),b=await browser(t),p=await b.newPage({viewport:{width:1440,height:1000}}),draft=structuredClone(contract.example);
 const images=await p.evaluate(()=>['red','blue'].map(color=>{const c=document.createElement('canvas');c.width=800;c.height=600;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,800,600);return c.toDataURL();}));
 draft.content.assets=images.map(data=>({hash:createHash('sha256').update(Buffer.from(data.split(',')[1],'base64')).digest('hex'),data}));
 draft.seq='002';draft.content.blocks=draft.content.blocks.slice(0,2);
 draft.content.sections=[{id:'mock-tabs',title:'合成双卡',tabs:draft.content.assets.map((a,i)=>({key:'tab'+i,label:'状态'+i,hash:a.hash})),cards:draft.content.blocks.map((v,i)=>({block:v.id,focus:{tab:'tab'+i,x:10,y:10,w:30,h:30}}))}];
 const published=dispatch(f.store,{op:'publish',draft});assert.equal(published.ok,true);
 await p.goto(f.c.origin+'/review/'+published.data.full_code);await p.getByRole('button',{name:'状态1',exact:true}).click();
 const drag=async(img)=>{const r=await img.boundingBox();await p.mouse.move(r.x+r.width*.15,r.y+r.height*.15);await p.mouse.down();await p.mouse.move(r.x+r.width*.35,r.y+r.height*.35,{steps:5});await p.mouse.up();};
 await p.locator('.state-tabbar').getByRole('button',{name:'+ 图片批注',exact:true}).click();await drag(p.locator('.stage-img'));
 await p.locator('#comment').fill('mock outer second tab');await p.locator('#save').click();await p.locator('#editor').waitFor({state:'hidden'});
 let notes=f.store.annotations(published.data.id);assert.equal(notes[0].anchor_json.block,draft.content.blocks[1].id);
 await p.getByRole('button',{name:'状态0',exact:true}).click();await p.locator('#notes').click();await p.getByRole('button',{name:'定位',exact:true}).click();
 assert.equal(await p.locator('.state-tab.is-active').textContent(),'状态1');assert.equal(await p.locator('.img-wrap .image-note-region').count(),1);
 await p.locator('.stage-img').click();await p.locator('#lightbox').getByRole('button',{name:'+ 图片批注',exact:true}).click();await drag(p.locator('#light-image'));
 await p.locator('#comment').fill('mock light second tab');await p.locator('#save').click();await p.locator('#editor').waitFor({state:'hidden'});
 notes=f.store.annotations(published.data.id);assert.equal(notes[1].anchor_json.block,draft.content.blocks[1].id);
 assert.equal(await p.locator('#light-stage .image-note-region').count(),2);assert.equal(await p.locator('.img-wrap .image-note-region').count(),2);
 await p.locator('#light-close').click();await p.getByRole('button',{name:'状态0',exact:true}).click();await p.locator('#notes').click();await p.getByRole('button',{name:'定位',exact:true}).last().click();
 assert.equal(await p.locator('.state-tab.is-active').textContent(),'状态1');await p.locator('.stage-img').click();assert.equal(await p.locator('#light-stage .image-note-region').count(),2);
});
