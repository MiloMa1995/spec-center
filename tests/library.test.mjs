import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers.mjs';
import {browser} from './browser.mjs';
import {dispatch,contract} from '../src/spec-service.mjs';
test('library one and eleven cards, grouping, search, canonical link, six/two columns and copy failure',async t=>{
 const f=await fixture(t),b=await browser(t),p=await b.newPage({viewport:{width:1440,height:900}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(f.c.origin);await p.locator('.knowledge-card').waitFor();
 assert.equal(await p.locator('.card-placeholder').count(),1);
 assert.equal(await p.locator('.knowledge-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),6);
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copied=value;}}}));
 await p.locator('.copy-code').click();await p.waitForFunction(()=>document.querySelector('#feedback').textContent.includes('已复制'));
 assert.match(await p.evaluate(()=>window.copied),/@R1$/);
 const code=await p.evaluate(()=>window.copied);
 assert.equal(await p.locator('.knowledge-card button').count(),0);assert.equal(await p.locator('.card-cover .status-badge').count(),1);assert.equal(await p.locator('.top-tip').isVisible(),false);
 await p.locator('.cover-link').click();await p.getByRole('link',{name:'查看 PRD',exact:true}).first().click();await p.locator('.hero-right').waitFor();
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copied=value;}}}));
 await p.locator('.hero-right button').click();
 await p.waitForFunction(()=>window.copied.startsWith('请按顺序更新 PRD'));
 assert.equal(await p.evaluate(()=>window.copied),[
  `请按顺序更新 PRD（${code}）：`,
  '1. 运行 spec-cli guide 获取最新 PRD 结构规范与字段示例（不要猜测格式）。',
  `2. 运行 spec-cli pull ${code} 将当前原稿 draft.json 与未处理批注 annotations.json 拉取到本地目录 ./${code}/。`,
  `3. 基于拉取到的 ./${code}/draft.json 与 annotations.json 中的 open 批注修改出下一轮新稿（保留旧轮，严禁覆盖）。`,
  `4. 运行 spec-cli publish ./${code}/draft.json --base-rev R1 校验并发布新轮次；若报错请按提示修正后再发。`,
  `5. 确认发布成功后，运行 spec-cli resolve ${code} --ids <已处理的批注ID,逗号分隔> --note "<处理结论>"，并把新链接发我审阅。`
 ].join('\n'));
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied');}}}));
 await p.locator('.copy-code').click();await p.locator('.copy-fallback textarea').waitFor();
 assert.match(await p.locator('.copy-fallback textarea').inputValue(),/@R1$/);
 await p.goto(f.c.origin);await p.locator('.knowledge-card').waitFor();await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('.knowledge-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),2);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 for(let i=1;i<=9;i++){const draft=structuredClone(contract.example);draft.seq=String(i).padStart(3,'0');assert.equal(dispatch(f.store,{op:'publish',draft}).ok,true);}
 await p.reload();await p.locator('.knowledge-card').first().waitFor();assert.equal(await p.locator('.knowledge-card').count(),1);
 assert.equal(await p.locator('.knowledge-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),2);
 const eleventh=structuredClone(contract.example);eleventh.seq='010';assert.equal(dispatch(f.store,{op:'publish',draft:eleventh}).ok,true);
 await p.reload();await p.locator('.knowledge-card').first().waitFor();assert.equal(await p.locator('.knowledge-card').count(),1);
 await p.getByLabel('按项目分组').check();assert.equal(await p.locator('.group-title').count(),1);
 await p.getByLabel('搜索 PRD').fill('no synthetic match');assert.equal(await p.locator('.knowledge-card').count(),0);await p.locator('.home-empty').waitFor();
 await p.getByLabel('搜索 PRD').fill('');await p.locator('.cover-link').first().click();await p.getByRole('link',{name:'查看 PRD',exact:true}).first().click();await p.locator('.doc-main').waitFor();
 assert.match(new URL(p.url()).pathname,/^\/review\/.+@R1$/);assert.equal(await p.getByRole('link',{name:'返回首页',exact:true}).count(),1);
 assert.deepEqual(errors,[]);
});
