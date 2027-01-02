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
 assert.equal(await p.locator('.knowledge-card .copy-code').count(),0);const code=f.first.full_code;
 assert.equal(await p.locator('.knowledge-card button').count(),0);assert.equal(await p.locator('.card-cover .status-badge').count(),1);assert.equal(await p.locator('.top-tip').isVisible(),false);
 await p.locator('.cover-link').click();await p.getByRole('link',{name:'查看 PRD',exact:true}).first().click();await p.locator('.hero-right').waitFor();
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copied=value;}}}));
 await p.locator('.hero-right button').click();
 await p.waitForFunction(()=>window.copied.startsWith('请按顺序更新 PRD'));
 assert.equal(await p.evaluate(()=>window.copied),[
  `请按顺序更新 PRD（${code}）：`,
  '1. 运行 spec-cli guide 获取最新 PRD 结构规范与字段示例（不要猜测格式）。按受影响项维护六章，小改不强补旧文。',
  `2. 运行 spec-cli pull ${code} --out ./${code}，保留原 draft.json 与 annotations.json，另存 next.json；保留块、锚点和版本锁。图片区域 x/y/w/h 为原图 0～1 归一化坐标（左上角与宽高），旧 x/y 为单点；按百分比定位，不自动裁图。多 Tab 按功能模块拆 card + block 并填 focus.tab。`,
  `3. 逐项写 handling.json（id、action、reason、evidence；明确换图用 replace_image=true，规则变化用 rule_changed=true 并写 acceptance）。另写 review.json：{"baseCode":"${code}","handling":<handling.json数组>}。未知语义交原复核岗。`,
  `4. 发布前运行 spec-cli check ./${code}/draft.json ./${code}/next.json ./${code}/annotations.json ./${code}/handling.json；处理确定性矛盾后运行 spec-cli publish ./${code}/next.json --base-rev R1 --review ./${code}/review.json 校验并发布新轮次；若报错请按提示修正后再发。`,
  `5. 确认发布成功后，先运行 spec-cli list --project DEMO，再运行 spec-cli pull <新编号> --out ./${code}-readback 回读并核对新稿与图片，取输出 readback 指纹。确认后运行 spec-cli resolve ${code} --ids <已处理的批注ID,逗号分隔> --note "<处理结论>" --readback <回读指纹>，未采纳或待核项不销项，不批量清空，并把新链接发回 Multica 审阅。`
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
