import test from 'node:test';import assert from 'node:assert/strict';import path from 'node:path';import {fixture} from './helpers.mjs';import {browser,evidence} from './browser.mjs';
async function assertLazyImages(page){
 const images=page.locator('.stage-img');
 assert.ok(await images.count()>0);
 for(const image of await images.all()){
  await image.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.waitForFunction(el=>el.getAttribute('src')===el.dataset.resource&&el.complete&&el.naturalWidth>0,await image.elementHandle());
  await image.evaluate(el=>{const r=el.getBoundingClientRect();window.scrollTo({top:scrollY+r.top<document.documentElement.scrollHeight/2?document.documentElement.scrollHeight:0,behavior:'instant'});});
  await page.waitForFunction(el=>{const r=el.getBoundingClientRect();return (r.bottom<=0||r.top>=innerHeight)&&!el.hasAttribute('src');},await image.elementHandle());
 }
 await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
}
async function assertCollapse(page,collapsed){
 const button=page.locator('#collapse'),tip=collapsed?'展开导航':'收起导航';
 assert.equal(await button.locator('svg').count(),1);
 assert.equal(await button.locator('svg path').count(),2);
 assert.equal(await button.getAttribute('aria-label'),tip);
 assert.equal(await button.getAttribute('data-tip'),tip);
 assert.equal(await button.getAttribute('aria-expanded'),String(!collapsed));
 assert.equal(await button.locator('#collapse-arrow').getAttribute('d'),collapsed?'m17 8 4 4-4 4z':'m21 8-4 4 4 4z');
}
test('R4 migrated interactions, responsive screenshots, persistence and failed save recovery',async t=>{if(!process.env.SPEC_EXAMPLE_HTML){t.skip('External example HTML not supplied; internal reference excluded');return;}const f=await fixture(t,true),b=await browser(t),page=await b.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(f.c.origin+'/review?id=1');await page.locator('.prd-section').first().waitFor();
 for(const [width,height] of [[1440,900],[390,844]]){await page.setViewportSize({width,height});await page.screenshot({path:path.join(evidence(),'review-'+width+'.png'),fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.setViewportSize({width:1440,height:900});await page.getByRole('button',{name:'无订单空态',exact:true}).first().click();assert.ok(await page.locator('.state-tab.is-active').first().textContent());await page.locator('.stage-img').first().click();await page.locator('#lightbox').waitFor();await page.click('#zoom-in');await page.click('#next');await page.keyboard.press('Escape');assert.equal(await page.locator('#lightbox').isVisible(),false);
 await page.locator('.annotatable').first().evaluate(el=>{const range=document.createRange();const text=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let leaf;while((leaf=text.nextNode())&&leaf.textContent.trim().length<9){}range.setStart(leaf,0);range.setEnd(leaf,9);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);el.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));});await page.click('#selection-add');await page.fill('#comment','synthetic text note');await page.click('#save');await page.locator('#editor').waitFor({state:'hidden'});await page.evaluate(()=>getSelection().removeAllRanges());
 await assertCollapse(page,false);await page.click('#collapse');await page.getByRole('button',{name:'\u5c55\u5f00\u5bfc\u822a',exact:true}).waitFor();await assertCollapse(page,true);await page.reload();await page.locator('.prd-section').first().waitFor();assert.ok(await page.locator('body').evaluate(e=>e.classList.contains('collapsed')));
 await assertCollapse(page,true);
 for(const [width,height] of [[1440,900],[390,844]]){await page.setViewportSize({width,height});await page.screenshot({path:path.join(evidence(),'collapse-restored-'+width+'.png')});}
 await page.click('#collapse');await page.getByRole('button',{name:'收起导航',exact:true}).waitFor();await assertCollapse(page,false);assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('collapsed')),false);
 await page.reload();await page.locator('.prd-section').first().waitFor();await assertCollapse(page,false);assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('collapsed')),false);await page.setViewportSize({width:1440,height:900});
 await page.getByRole('button',{name:'+ 图片批注',exact:true}).first().click();const imageBox=await page.locator('.stage-img').first().boundingBox();await page.mouse.move(imageBox.x+imageBox.width*.2,imageBox.y+Math.min(40,imageBox.height*.2));await page.mouse.down();await page.mouse.move(imageBox.x+imageBox.width*.4,imageBox.y+Math.min(100,imageBox.height*.4),{steps:5});await page.mouse.up();await page.fill('#comment','synthetic browser image note');await page.route('**/api/docs/1/annotations',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'SYNTHETIC_FAILURE'}})}));await page.click('#save');await page.locator('#save-error').filter({hasText:'SYNTHETIC_FAILURE'}).waitFor();assert.equal(await page.inputValue('#comment'),'synthetic browser image note');await page.unroute('**/api/docs/1/annotations');await page.click('#save');await page.locator('#editor').waitFor({state:'hidden'});await page.click('#notes');await page.locator('.note').first().waitFor();await page.getByRole('button',{name:'定位',exact:true}).first().click();assert.equal(await page.locator('#drawer').isVisible(),false);await page.locator('.annotatable').last().waitFor();assert.ok((await page.locator('.annotatable').last().textContent()).includes('CSV'));await assertLazyImages(page);assert.deepEqual(errors,[]);
});

test('TOC follows settled anchor navigation and manual scrolling at CSS scroll offsets',async t=>{if(!process.env.SPEC_EXAMPLE_HTML){t.skip('External example HTML not supplied; internal reference excluded');return;}
 const f=await fixture(t,true),b=await browser(t),page=await b.newPage({viewport:{width:1440,height:900}});
 await page.goto(f.c.origin+'/review?id=1');await page.locator('.prd-section').first().waitFor();
 await assertLazyImages(page);
 const targets=['sec-filter','sec-kpi','sec-table','sec-decisions'];
 for(const id of targets){
  await page.locator('.toc a[href="#'+id+'"]').click();
  // Wait for the browser's actual anchor destination, independently of the active class.
  await page.waitForFunction(id=>{const el=document.getElementById(id);const expected=(parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0)+(parseFloat(getComputedStyle(el).scrollMarginTop)||0);return Math.abs(el.getBoundingClientRect().top-expected)<2;},id);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('.toc a.is-active').getAttribute('href'),'#'+id,'settled anchor '+id);
  assert.equal(await page.locator('.toc a[aria-current="location"]').getAttribute('href'),'#'+id);
 }
 for(const [id,previous] of [['sec-filter','sec-overview'],['sec-kpi','sec-filter'],['sec-table','sec-kpi'],['sec-decisions','sec-mobile']]){
  for(const [delta,expected] of [[12,previous],[-12,id]]){
   await page.evaluate(({id,delta})=>{const el=document.getElementById(id),offset=(parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0)+(parseFloat(getComputedStyle(el).scrollMarginTop)||0);window.scrollTo({top:scrollY+el.getBoundingClientRect().top-offset-delta,behavior:'instant'});},{id,delta});
   await page.waitForFunction(expected=>document.querySelector('.toc a.is-active')?.hash==='#'+expected,expected);
   assert.equal(await page.locator('.toc a[aria-current="location"]').getAttribute('href'),'#'+expected,'manual crossing '+id+' delta '+delta);
  }
 }
 await page.screenshot({path:path.join(evidence(),'toc-decisions-1440.png')});
});