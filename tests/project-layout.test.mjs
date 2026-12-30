import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers.mjs';
import {browser} from './browser.mjs';
import path from 'node:path';
import {dispatch,contract} from '../src/spec-service.mjs';
test('project page structure and independent system summaries',async t=>{
 const f=await fixture(t),b=await browser(t),p=await b.newPage({viewport:{width:1440,height:900}});
 f.store.run('INSERT INTO project_versions VALUES(?,?,?,?)','DEMO','V1.2.0','Synthetic system release','Synthetic system summary independent of PRD');
 await p.goto(f.c.origin);await p.locator('.knowledge-card').waitFor();assert.equal(await p.locator('.card-summary').textContent(),'Synthetic system summary independent of PRD');assert.equal(await p.locator('.cover-sub').count(),1);
 for(const [project,version] of [['EXAMPLE_A','V1.0.0'],['EXAMPLE_B','V1.1.0'],['EXAMPLE_C','V1.2.0']]){const draft=structuredClone(contract.example);Object.assign(draft,{project,version});assert.equal(dispatch(f.store,{op:'publish',draft}).ok,true);}
 await p.reload();await p.locator('.knowledge-card').first().waitFor();const heights=await p.locator('.knowledge-card').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().height));assert.ok(Math.max(...heights)-Math.min(...heights)<2);
 await p.screenshot({path:path.join(process.env.SPEC_UI_EVIDENCE||f.dir,'home-1440.png'),fullPage:true});
 await p.setViewportSize({width:390,height:844});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.goto(f.c.origin+'/projects/DEMO');await p.locator('.project-hero').waitFor();assert.equal(await p.locator('.summary-title').first().textContent(),'Synthetic system release');assert.equal(await p.locator('.table-card-head').count(),1);assert.equal(await p.locator('.project-hero .btn-primary').textContent(),'打开最新 PRD');assert.ok(await p.locator('.table-scroll').evaluate(n=>n.scrollWidth>n.clientWidth));
 await p.setViewportSize({width:1440,height:900});await p.screenshot({path:path.join(process.env.SPEC_UI_EVIDENCE||f.dir,'project-1440.png'),fullPage:true});
 assert.equal(f.store.get('SELECT name FROM projects WHERE project_code=?','EXAMPLE_A').name,'Example Alpha');
});

