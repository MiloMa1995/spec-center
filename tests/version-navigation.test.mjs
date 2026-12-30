import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,annotation} from './helpers.mjs';
import {browser} from './browser.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';
import {compareVersion,currentDocs,latestFor} from '../public/versions.js';
test('numeric project versions outrank revisions and retain same-version sequences',()=>{
 const rows=[{id:1,version:'V1.2.0',spec_key:'DEMO-V1.2.0-001',rev:10},{id:2,version:'V1.10.0',spec_key:'DEMO-V1.10.0-002',rev:1},{id:3,version:'V1.10.0',spec_key:'DEMO-V1.10.0-001',rev:1},{id:4,version:'V1.10.0',spec_key:'DEMO-V1.10.0-001',rev:2}];
 assert.ok(compareVersion('V1.10.0','V1.2.0')>0);assert.deepEqual(currentDocs(rows).map(d=>d.id),[4,2,1]);assert.equal(latestFor(rows,rows[0]).id,4);assert.equal(latestFor(rows,rows[2]).id,4);assert.equal(latestFor(rows,rows[1]).id,2);
});
test('version navigation, project columns, search and unsaved switch protection in browser',async t=>{
 const f=await fixture(t),b=await browser(t),p=await b.newPage({viewport:{width:1440,height:900}});
 for(const [version,seq,rev,title] of [['V1.10.0','001',1,'Current one'],['V1.10.0','001',2,'Current revised'],['V1.10.0','002',1,'Current two']]){const d=structuredClone(contract.example);Object.assign(d,{version,seq,rev:'R'+rev,title});d.content.intro='Synthetic summary';assert.equal(dispatch(f.store,{op:'publish',draft:d,...(rev>1?{baseRev:'R1'}:{})}).ok,true);}
 await p.goto(f.c.origin+'/review/DEMO-V1.2.0-001@R1');await p.locator('#version-state').waitFor();assert.equal(await p.locator('#version-state').textContent(),'历史版本');assert.match(await p.locator('#latest-link').getAttribute('href'),/V1.10.0-001@R2$/);
 await p.goto(f.c.origin+'/projects/DEMO');await p.locator('.versions-table').waitFor();assert.equal(await p.getByRole('link',{name:'查看 PRD',exact:true}).count(),3);assert.deepEqual(await p.locator('.versions-table tr').nth(1).locator('td').last().locator('a').evaluateAll(es=>es.map(e=>e.getAttribute('href'))),['/review/DEMO-V1.10.0-001@R2','/review/DEMO-V1.10.0-002@R1']);assert.equal(await p.locator('.versions-table th').count(),6);assert.equal(await p.getByRole('link',{name:'返回首页',exact:true}).count(),2);
 await p.goto(f.c.origin+'/review/DEMO-V1.10.0-001@R1');await p.locator('.archive-link').click();await p.locator('.revision-history').waitFor();assert.equal(await p.locator('.revision-list').count(),0);assert.deepEqual(await p.locator('.revision-history a').allTextContents(),['DEMO-V1.10.0-001@R2','DEMO-V1.10.0-001@R1']);assert.equal(await p.locator('.revision-history [aria-current="page"]').textContent(),'DEMO-V1.10.0-001@R1');await p.locator('.revision-history').getByRole('button',{name:'关闭',exact:true}).click();assert.equal(await p.locator('.revision-history').isVisible(),false);
 await p.goto(f.c.origin);await p.locator('.knowledge-card').waitFor();await p.getByLabel('搜索 PRD').fill('合成测试');assert.equal(await p.locator('.cover-version').textContent(),'V1.10.0');assert.equal(await p.locator('.card-summary').textContent(),'该系统版本的整体简介待补充。');assert.equal(await p.getByRole('link',{name:'版本迭代 →',exact:true}).count(),1);assert.equal(await p.locator('.cover-project').evaluate(e=>getComputedStyle(e).whiteSpace),'nowrap');
 const ann=annotation(f.store);f.store.add(1,ann,'local-dev');f.store.add(1,{...ann,comment:'second'},'local-dev');
 await p.goto(f.c.origin+'/review/DEMO-V1.2.0-001@R1');await p.locator('mark.prd-hl').first().click();await p.locator('#editor').waitFor();await p.fill('#comment','unsaved');await p.locator('#note-switch button').first().click();assert.equal(await p.locator('#comment').inputValue(),'unsaved');p.once('dialog',d=>d.dismiss());await p.locator('#note-switch button').last().click();assert.equal(await p.locator('#comment').inputValue(),'unsaved');p.once('dialog',d=>d.accept());await p.locator('#note-switch button').last().click();assert.equal(await p.locator('#comment').inputValue(),'second');
});
