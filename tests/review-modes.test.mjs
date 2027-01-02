import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fixture,png,annotation} from './helpers.mjs';
import {createHash} from 'node:crypto';
import {browser,evidence} from './browser.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';

test('full review without mode controls at desktop and narrow widths',async t=>{if(!process.env.SPEC_EXAMPLE_HTML){t.skip('External example HTML not supplied; internal reference excluded');return;}
 const f=await fixture(t,true),b=await browser(t),page=await b.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(f.c.origin+'/review/'+f.first.full_code);await page.locator('.split-row').first().waitFor();
 for(const [width,height] of [[1440,900],[390,844]]){
  await page.setViewportSize({width,height});
  assert.equal(await page.locator('.review-modes,[data-review-mode],.revision-changes').count(),0);
  for(const name of ['完整方案','设计预览','本轮修改'])assert.equal(await page.getByRole('button',{name,exact:true}).count(),0);
  assert.equal(await page.locator('.prd-section[hidden]').count(),0);
  assert.ok(await page.locator('.split-left').count()>0);assert.ok(await page.locator('.split-right').count()>0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:path.join(evidence(),'review-'+width+'.png'),fullPage:false});
 }
 assert.deepEqual(errors,[]);
});
test('current counts remain isolated from previous revision notes',async t=>{
 const f=await fixture(t),draft=structuredClone(contract.example);draft.project='MOCK';draft.content.blocks[0].text='Synthetic original overview';
 const first=dispatch(f.store,{op:'publish',draft}).data;const note=f.store.add(first.id,annotation(f.store,first.id),'mock_owner');
 draft.rev='R2';draft.content.blocks[0].text='Synthetic revised overview';dispatch(f.store,{op:'publish',draft,baseRev:'R1'});
 const b=await browser(t),page=await b.newPage();
 for(const [code,count] of [['MOCK-V1.0.0-001@R2','0'],[first.full_code,'1']]){
  await page.goto(f.c.origin+'/review/'+code);await page.locator('.prd-section').first().waitFor();assert.equal(await page.locator('#notes .ann-count-badge').textContent(),count);
 }
 assert.equal(dispatch(f.store,{op:'resolve',code:first.full_code,ids:[note.id],note:'Synthetic resolution',archive:false}).ok,true);
 await page.reload();await page.locator('.prd-section').first().waitFor();assert.equal(await page.locator('#notes .ann-count-badge').textContent(),'0');
});
test('document permission and network errors recover through retry',async t=>{
 const f=await fixture(t),b=await browser(t),page=await b.newPage(),route='**/api/docs/by-code?*';
 await page.route(route,r=>r.fulfill({status:403,contentType:'application/json',body:'{"error":{"code":"FORBIDDEN"}}'}));
 await page.goto(f.c.origin+'/review/'+f.first.full_code);await page.getByRole('button',{name:'重试',exact:true}).waitFor();
 await page.unroute(route);await page.getByRole('button',{name:'重试',exact:true}).click();await page.locator('.prd-section').first().waitFor();await page.route(route,r=>r.abort());await page.goto(f.c.origin+'/review/'+f.first.full_code);await page.getByRole('button',{name:'重试',exact:true}).waitFor();
 await page.unroute(route);await page.getByRole('button',{name:'重试',exact:true}).click();await page.locator('.prd-section').first().waitFor();
});
test('only the visible page and selected state mount image sources',async t=>{
 const f=await fixture(t),draft=structuredClone(contract.example);draft.project='MOCK';
 const assets=[Buffer.from(png,'base64'),Buffer.concat([Buffer.from(png,'base64'),Buffer.from([0])])].map(bytes=>({hash:createHash('sha256').update(bytes).digest('hex'),data:'data:image/png;base64,'+bytes.toString('base64')}));
 draft.content.assets=assets;draft.content.sections[0].tabs=assets.map((a,i)=>({key:'mock_'+i,label:'Mock state '+i,hash:a.hash}));
 dispatch(f.store,{op:'publish',draft});const b=await browser(t),page=await b.newPage({viewport:{width:1440,height:900}}),requests=[];
 page.on('request',r=>{if(r.url().includes('/assets/'))requests.push(r.url());});
 await page.goto(f.c.origin+'/review/MOCK-V1.0.0-001@R1');await page.locator('.stage-img[src]').waitFor();
 assert.equal(requests.some(u=>u.includes(assets[1].hash)),false);
 await page.getByRole('button',{name:'Mock state 1',exact:true}).click();await page.waitForFunction(hash=>document.querySelector('.stage-img').src.includes(hash),assets[1].hash);
 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await page.waitForFunction(()=>!document.querySelector('.stage-img').hasAttribute('src'));
 await page.screenshot({path:path.join(evidence(),'speclite-resource-released.png')});
 console.log('SYNTHETIC_IMAGE_REQUESTS='+requests.length);
});
