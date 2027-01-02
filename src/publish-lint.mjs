import fs from 'node:fs';
const contract=JSON.parse(fs.readFileSync(new URL('./spec-contract.json',import.meta.url),'utf8'));
// Advisory checks only: legacy drafts and small revisions remain publishable.
export function publishLint(draft){
 const warnings=[],content=draft.content||{},sections=content.sections||[],blocks=content.blocks||[];
 const add=(code,path,message)=>warnings.push({code,path,message});
 for(const title of ['产品概述','方案与范围','业务流程','功能与设计','验收标准','变更记录'])if(!sections.some(s=>s.title?.includes(title)))add('MISSING_CHAPTER','/content/sections','建议补充：'+title);
 const vague=contract.vague_words;
 blocks.forEach((b,i)=>{const p='/content/blocks/'+i,text=b.text||'';
  for(const word of vague)if(text.includes(word))add('VAGUE_WORD',p,'请明确行为与验收：'+word);
  if(/判断|条件|规则|逻辑/.test(text)&&(!/正例|正常|成功/.test(text)||!/反例|异常|失败/.test(text)))add('MISSING_EXAMPLES',p,'判断规则建议同时写正例与反例');
 });
 sections.forEach((s,i)=>{const tabs=(s.tabs||[]).filter(t=>t.hash),cards=s.cards||[],p='/content/sections/'+i;
  if(tabs.length&&!cards.some(c=>c.focus))add('IMAGE_WITHOUT_FOCUS',p,'配图需标注功能焦点');
  if(tabs.length>1&&cards.some(c=>c.focus&&!c.focus.tab))add('TAB_OWNERSHIP_MISSING',p,'多 Tab 请按功能模块拆独立 card + block，并填 focus.tab');
  if(/待补|未更新/.test(s.subtitle||''))add(draft.doc_type==='baseline'?'MASTER_SCREENSHOT_PENDING':'INCREMENTAL_IMAGE_PENDING',p,draft.doc_type==='baseline'?'全量稿变更页截图尚未更新':'增量稿尚待补充定稿图');
 });
 if(draft.doc_type==='baseline'&&/JOB-\d+|backlog|排期/i.test(JSON.stringify(content)))add('BASELINE_PROCESS_LEAK','/content','基线请移除研发过程信息');
 return warnings;
}
