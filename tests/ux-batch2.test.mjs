import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,annotation} from './helpers.mjs';
import {browser,evidence} from './browser.mjs';
import path from 'node:path';

test('same PRD card toggles spotlight while annotation click preserves it',async t=>{if(!process.env.SPEC_EXAMPLE_HTML){t.skip('External example HTML not supplied; internal reference excluded');return;}
 const f=await fixture(t,true),b=await browser(t),p=await b.newPage();await p.goto(f.c.origin+'/review?id=1');
 const card=p.locator('.split-right .dim-card').first();await card.waitFor();
 await card.locator('h3').click();const box=p.locator('.spotlight:visible');assert.equal(await box.count(),1);
 await card.locator('h3').click();assert.equal(await p.locator('.spotlight:visible').count(),0);
 await card.locator('h3').click();assert.equal(await p.locator('.spotlight:visible').count(),1);
 assert.equal(await card.evaluate(e=>e.classList.contains('is-selected')),true);
 const blockId=await card.locator('.annotatable').getAttribute('id'),block=f.store.detail(1).content.blocks.find(x=>x.id===blockId);
 const added=await f.request('/api/docs/1/annotations','POST',{chapter:block.chapter,quote:block.text.slice(0,12),comment:'synthetic coexistence',kind:'text',anchor_json:{block:block.id,start:0,end:12}});assert.equal(added.status,201);
 await p.reload();await card.locator('h3').click();
 await card.locator('mark.prd-hl').first().click();await p.locator('#editor').waitFor();
 assert.equal(await card.evaluate(e=>e.classList.contains('is-selected')),true);assert.equal(await p.locator('.spotlight:visible').count(),1);assert.equal(await p.locator('#drawer').isVisible(),false);
 await p.click('#cancel');await card.locator('.hl-num').first().click();await p.locator('#editor').waitFor();assert.equal(await card.evaluate(e=>e.classList.contains('is-selected')),true);assert.equal(await p.locator('.spotlight:visible').count(),1);await p.click('#cancel');
 await p.screenshot({path:path.join(evidence(),'ux-card-selected.png')});
});

test('drawer preference validates partial updates and preserves old rows',async t=>{
 const f=await fixture(t);f.store.run('INSERT INTO preferences(owner_sub,collapsed) VALUES(?,1)','local-reviewer');
 assert.equal((await f.request('/api/preferences')).data.data.drawer_width,410);
 for(const value of [null,'600',409,10001,500.5])assert.equal((await f.request('/api/preferences','PATCH',{drawer_width:value})).status,400);
 assert.equal((await f.request('/api/preferences','PATCH',{drawer_width:720})).status,200);
 let pref=(await f.request('/api/preferences')).data.data;assert.equal(pref.collapsed,true);assert.equal(pref.drawer_width,720);
 await f.request('/api/preferences','PATCH',{collapsed:false});pref=(await f.request('/api/preferences')).data.data;assert.equal(pref.drawer_width,720);
});

test('drawer drag persists, badges stay single line and viewport clamps',async t=>{
 const f=await fixture(t);for(let i=0;i<6;i++)f.store.add(1,{...annotation(f.store),chapter:'合成超长章节标题'.repeat(15)},'local-reviewer');
 const b=await browser(t),p=await b.newPage({viewport:{width:1440,height:900}});await p.goto(f.c.origin+'/review?id=1');await p.click('#notes');
 const h=await p.locator('.drawer-resize').boundingBox();await p.mouse.move(h.x+4,h.y+100);await p.mouse.down();await p.mouse.move(h.x-296,h.y+100);await p.mouse.up();
 await p.waitForFunction(()=>document.querySelector('#drawer').getBoundingClientRect().width>700);
 await p.waitForFunction(async()=> (await (await fetch('/api/preferences')).json()).data.drawer_width>700);
 await p.reload();await p.click('#notes');assert.ok((await p.locator('#drawer').boundingBox()).width>700);
 await p.setViewportSize({width:390,height:844});assert.ok((await p.locator('#drawer').boundingBox()).width<=390);
 assert.equal(await p.locator('.ann-item-id').first().evaluate(e=>getComputedStyle(e).whiteSpace),'nowrap');
 assert.ok(await p.locator('#close-drawer').isVisible());await p.screenshot({path:path.join(evidence(),'ux-drawer-mobile.png')});
});

test('quick scroll hides for short pages and navigates long pages below drawer',async t=>{
 const f=await fixture(t),b=await browser(t),p=await b.newPage({reducedMotion:'reduce'});await p.goto(f.c.origin+'/review?id=1');await p.locator('.quick-scroll').waitFor({state:'attached'});
 await p.evaluate(()=>{document.querySelector('.doc-main').style.minHeight='5000px';});await p.locator('.quick-scroll').waitFor();
 await p.getByRole('button',{name:'回到底部',exact:true}).click();await p.waitForFunction(()=>scrollY>3000);await p.waitForFunction(()=>document.querySelector('.quick-scroll button:last-child').disabled);
 await p.getByRole('button',{name:'回到顶部',exact:true}).click();await p.waitForFunction(()=>scrollY===0);
 assert.ok(await p.locator('.quick-scroll').evaluate(e=>+getComputedStyle(e).zIndex<8200));
});
