import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fixture} from './helpers.mjs';
import {browser} from './browser.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';

test('toolbar over ten rows including revisions keeps native checkbox and approved grid breakpoints',async t=>{
 const f=await fixture(t),b=await browser(t),p=await b.newPage({viewport:{width:1440,height:900}});
 for(let n=2;n<=10;n++){const draft=structuredClone(contract.example);draft.seq=String(n).padStart(3,'0');assert.equal(dispatch(f.store,{op:'publish',draft}).ok,true);}
 await p.goto(f.c.origin);await p.locator('.knowledge-card').waitFor();assert.equal(await p.getByLabel('按项目分组').isVisible(),false);
 const revised=structuredClone(contract.example);revised.seq='010';revised.rev='R2';assert.equal(dispatch(f.store,{op:'publish',draft:revised,baseRev:'R1'}).ok,true);
 await p.reload();const checkbox=p.getByLabel('按项目分组');await checkbox.waitFor();
 assert.deepEqual(await p.locator('.home-toolbar').evaluate(n=>[...n.children].map(c=>c.tagName)),['H1','SELECT','SELECT','INPUT','LABEL']);
 assert.equal(await p.locator('.home-toolbar h1').textContent(),'全部项目 · 1');
 const size=await checkbox.boundingBox();assert.ok(size.width>=10&&size.width<=20);assert.ok(size.height>=10&&size.height<=20);
 assert.equal(await p.locator('.cover-version').textContent(),'V1.2.0');
 await checkbox.check();assert.equal(await p.locator('.group-title').count(),1);await checkbox.uncheck();assert.equal(await p.locator('.group-title').count(),0);
 for(const [width,columns] of [[1440,6],[1121,6],[1120,4],[1024,4],[721,4],[720,2],[390,2]]){
  await p.setViewportSize({width,height:900});assert.equal(await p.locator('.knowledge-grid').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),columns,'columns at '+width);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
  const box=await checkbox.boundingBox();assert.ok(box.width<=20&&box.height<=20,'checkbox at '+width);
  if([1440,1024,390].includes(width))await p.screenshot({path:path.join(process.env.EXAMPLE_B_UI_EVIDENCE||f.dir,'toolbar-'+width+'.png'),fullPage:true});
 }
});
