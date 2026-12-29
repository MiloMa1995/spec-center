import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fixture,annotation} from './helpers.mjs';
import {browser,evidence} from './browser.mjs';
import {resolveCode} from '../src/revisions.mjs';
test('review header, drawer handoff, three-second toast, expansion and frozen revision',async t=>{
 const f=await fixture(t),b=await browser(t),p=await b.newPage({viewport:{width:1440,height:900}});
 await p.goto(f.c.origin+'/review?id=1');await p.locator('.hero-right button').waitFor();
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copied=value;}}}));
 assert.equal(await p.locator('.doc-actions').count(),0);assert.equal(await p.locator('.top-tip').isVisible(),true);
 await p.locator('.hero-right button').click();await p.locator('#feedback.is-show').waitFor();
 assert.equal(await p.locator('#feedback').evaluate(e=>getComputedStyle(e).position),'fixed');
 await p.click('#notes');await p.click('#copy-notes');assert.ok((await p.evaluate(()=>window.copied)).includes('5. 确认发布成功后'));
 await p.click('#close-drawer');
 for(const [width,height] of [[1440,900],[1920,1080],[390,844]]){
  await p.setViewportSize({width,height});
  if(width>600){const aligned=await p.locator('.hero-right').evaluate(e=>{const [a,b]=[...e.children].map(n=>n.getBoundingClientRect());return Math.abs(a.right-b.right)<2;});assert.ok(aligned);}
  const before=await p.locator('.doc-main').boundingBox();await p.click('#collapse');
  await p.waitForFunction(()=>document.body.classList.contains('collapsed'));await p.waitForTimeout(250);
  const after=await p.locator('.doc-main').boundingBox();if(width>600){assert.ok(after.width>before.width+150);assert.ok(Math.abs(after.x+after.width-width)<2);}
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.screenshot({path:path.join(evidence(),'polish-collapsed-'+width+'.png')});await p.click('#collapse');
 }
 await p.locator('.hero-right button').click();await p.locator('#feedback.is-show').waitFor();await p.waitForTimeout(1800);assert.equal(await p.locator('#feedback').isVisible(),true);await p.locator('#feedback.is-show').waitFor({state:'hidden',timeout:2200});
 const a=f.store.add(1,annotation(f.store),'local-reviewer');resolveCode(f.store,f.first.full_code,[a.id],'fixed');
 await p.reload();await p.getByText('已归档 · 只读',{exact:true}).waitFor();assert.equal(await p.locator('.hero-right button').count(),0);
 assert.equal(await p.locator('.top-tip').isVisible(),false);await p.click('#notes');assert.equal(await p.getByRole('button',{name:'修改',exact:true}).count(),0);
 await p.goto(f.c.origin+'/archives');await p.locator('.listing').waitFor();assert.equal(await p.locator('.top-tip').isVisible(),false);assert.equal(await p.getByRole('link',{name:'查看只读原稿'}).count(),1);
});
