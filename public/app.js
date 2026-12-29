import {selectionBubble,paintHighlights} from './annotations.js';
import {initLightbox} from './lightbox.js';
const $=s=>document.querySelector(s),root=$('#app');let doc,anchor,editing,busy=false;
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(label,fn,cls)=>{const b=make('button',label,cls);b.type='button';b.onclick=()=>Promise.resolve(fn()).catch(showError);return b;};
let toastTimer;
function toast(message,error=false){const node=$('#feedback');clearTimeout(toastTimer);node.replaceChildren(make('span',error?'⚠':'✓','toast-icon'),make('span',message));node.classList.toggle('is-error',error);node.setAttribute('aria-live',error?'assertive':'polite');node.classList.add('is-show');toastTimer=setTimeout(()=>node.classList.remove('is-show'),3000);}
const showError=e=>toast('操作失败，请重试（'+e.message+'）',true);
async function api(path,method='GET',data){const r=await fetch(path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});if(!r.ok)throw new Error((await r.json()).error.code);return r.status===204?null:(await r.json()).data;}
function begin(a,quote,ann){if(doc.is_archived)return;anchor=a;editing=ann;$('#quote').textContent=quote;$('#comment').value=ann?.comment||'';$('#save-error').textContent='';$('#editor').showModal();$('#comment').focus();}
$('#cancel').onclick=()=>$('#editor').close();
$('#save').onclick=async()=>{if(busy)return;busy=true;$('#save').disabled=true;try{if(editing)await api('/api/annotations/'+editing.id,'PATCH',{comment:$('#comment').value});else await api('/api/docs/'+doc.id+'/annotations','POST',{...anchor,comment:$('#comment').value});doc.annotations=(await api('/api/docs/'+doc.id)).annotations;$('#editor').close();notes();toast('已保存');}catch(e){showError(e);$('#save-error').textContent='保存失败，草稿已保留：'+e.message;}finally{busy=false;$('#save').disabled=false;}};
function jump(a){const block=document.getElementById(a.anchor_json.block);if(!block){showError(new Error('锚点已失效，意见仍保留'));return;}$('#drawer').hidden=true;closeDrawer();block.scrollIntoView({block:'center'});block.classList.add('pin');setTimeout(()=>block.classList.remove('pin'),2000);}
function closeDrawer(){$('#drawer').hidden=true;$('#drawer-backdrop').hidden=true;}
function openNote(ann){$('#drawer').hidden=false;$('#drawer-backdrop').hidden=false;notes();if(ann){document.querySelectorAll('.prd-hl.is-active').forEach(n=>n.classList.remove('is-active'));document.querySelectorAll('.prd-hl').forEach(n=>{if(n.dataset.annotation===String(ann.id))n.classList.add('is-active');});const card=document.getElementById('note-'+ann.id);card?.classList.add('is-active');card?.scrollIntoView({block:'nearest'});}}
function notes(){const list=$('#note-list');list.replaceChildren();const count=doc.annotations.filter(a=>a.status==='open').length;$('#notes').replaceChildren(make('span','待改意见'),make('span',String(count),'ann-count-badge'));$('#drawer-count').textContent=count+' 条待处理意见';
 if(!doc.annotations.length)list.append(make('p','暂无修改意见。选中正文文字或在图片上添加批注。','ann-empty'));
 for(const a of doc.annotations){const card=make('article',undefined,'note ann-item');card.id='note-'+a.id;const head=make('div',undefined,'ann-item-head');head.append(make('span','#'+a.num,'ann-item-id'),make('span',a.chapter));const actions=make('div',undefined,'ann-item-btns');actions.append(button('定位',()=>jump(a),'btn-secondary'));card.append(head,make('blockquote',a.quote||'图片批注','ann-item-quote'),make('p',a.comment,'ann-item-text'),make('small',a.status==='open'?'待处理':a.resolution_note||'已处理'),actions);
 if(a.status==='open')actions.append(button('修改',()=>begin(null,a.quote,a),'btn-secondary'),button('删除',async()=>{if(!confirm('确认删除这条草稿或错标意见？'))return;await api('/api/annotations/'+a.id,'DELETE');doc.annotations=doc.annotations.filter(x=>x.id!==a.id);notes();toast('已删除');},'btn-danger'));list.append(card);}
 paintHighlights(doc,openNote);
}
$('#notes').onclick=()=>openNote();$('#close-drawer').onclick=closeDrawer;$('#drawer-backdrop').onclick=e=>{if(e.target===$('#drawer-backdrop'))closeDrawer();};
$('#copy-notes').onclick=()=>copy(handoff(doc));function applyCollapsed(collapsed){document.body.classList.toggle('collapsed',collapsed);const tip=collapsed?'展开导航':'收起导航';const button=$('#collapse');button.setAttribute('aria-label',tip);button.setAttribute('data-tip',tip);button.setAttribute('aria-expanded',String(!collapsed));$('#collapse-arrow').setAttribute('d',collapsed?'m17 8 4 4-4 4z':'m21 8-4 4 4 4z');}
$('#collapse').onclick=async()=>{const collapsed=!document.body.classList.contains('collapsed');await api('/api/preferences','PATCH',{collapsed});applyCollapsed(collapsed);};
const light=initLightbox(()=>doc?.content.assets||[]);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer();});
const stages=new Map();
let stickyFrame=0;
function syncSticky(){if(stickyFrame)return;stickyFrame=requestAnimationFrame(()=>{stickyFrame=0;const rows=[...document.querySelectorAll('.split-row')].map(row=>{const left=row.querySelector('.split-left'),right=row.querySelector('.split-right');return {left,right,lh:left.offsetHeight,rh:right.offsetHeight};});for(const {left,right,lh,rh} of rows){left.classList.toggle('is-sticky-col',innerWidth>900&&rh>lh+40);right.classList.toggle('is-sticky-col',innerWidth>900&&lh>rh+40);}});}
window.addEventListener('resize',syncSticky);document.addEventListener('load',syncSticky,true);
function richNode(r){if(r.text!==undefined)return document.createTextNode(r.text);const node=r.tag==='preview'?button('',()=>{switchTab(r.section,r.tab);document.getElementById(r.section)?.scrollIntoView();},'preview-chip'):make(['ul','ol','li','p','strong','em','code','br'].includes(r.tag)?r.tag:'span');for(const child of r.children||[])node.append(richNode(child));return node;}
function decisionNode(d){const card=make('article',undefined,'decision-card'),top=make('div',undefined,'decision-top');top.append(make('span',d.number,'decision-no'),make('h3',d.title));card.append(top,make('div',d.recommendation,'decision-rec'),make('p',d.reason,'decision-reason'));const opts=make('div',undefined,'decision-opts');for(const o of d.options)opts.append(make('div',o.text,'decision-opt'+(o.recommended?' is-rec':'')));card.append(opts);return card;}
const selectText=(words,b)=>{if(!doc.is_archived)selectionBubble(words,b,begin);};
function switchTab(section,key){const stage=stages.get(section);if(!stage)return;const tab=stage.section.tabs.find(t=>t.key===key);if(!tab)return;stage.buttons.forEach((b,i)=>b.classList.toggle('is-active',stage.section.tabs[i].key===key));stage.wrap.hidden=key==='side-by-side';stage.compare.hidden=key!=='side-by-side';if(tab.hash){stage.hash=tab.hash;const asset=doc.content.assets.find(a=>a.hash===tab.hash);stage.img.src=asset.url;}stage.img.classList.toggle('is-mobile',key==='mobile');stage.box.hidden=true;requestAnimationFrame(syncSticky);}
function sectionView(section){
 const outer=make('section',undefined,'prd-section');outer.id=section.id;const head=make('header',undefined,'sec-head');if(section.tier)head.append(make('span',section.tier,'tier-pill'+(section.tierMod?' is-mod':'')));head.append(make('h2',section.title));if(section.subtitle)head.append(make('p',section.subtitle,'sec-sub'));outer.append(head);const split=make('div',undefined,'split-row'),left=make('div',undefined,'split-left'),right=make('div',undefined,'split-right');split.append(left,right);if(section.tabs.length)outer.append(split);else outer.classList.add('text-section');
 if(section.tabs.length){const stage=make('div',undefined,'visual-stage'),tabs=make('div',undefined,'state-tabs'),wrap=make('div',undefined,'img-wrap'),img=make('img',undefined,'stage-img'),box=make('div',undefined,'spotlight'),label=make('span');img.alt=section.title;box.hidden=true;box.append(label);wrap.append(img,box);wrap.onclick=()=>light(doc.content.assets.findIndex(a=>a.hash===stages.get(section.id).hash));
 const compare=make('div',undefined,'compare');compare.hidden=true;for(const key of ['mobile','full']){const t=section.tabs.find(t=>t.key===key);if(t?.hash){const i=make('img');i.src=doc.content.assets.find(a=>a.hash===t.hash).url;i.alt=t.label;i.onclick=()=>light(doc.content.assets.findIndex(a=>a.hash===t.hash));compare.append(i);}}
 const buttons=section.tabs.map(t=>button(t.label,()=>switchTab(section.id,t.key),'state-tab'));tabs.append(...buttons);const tabbar=make('div',undefined,'state-tabbar');tabbar.append(tabs,button('+ 图片批注',()=>{const hash=stages.get(section.id).hash,block=section.cards[0]?.block;if(!block)return;begin({chapter:section.title,quote:'',kind:'image',anchor_json:{block,hash,x:.5,y:.5}},section.title);}));stage.append(tabbar,wrap,compare);if(doc.is_archived)tabbar.lastElementChild.hidden=true;left.append(stage);stages.set(section.id,{section,buttons,wrap,compare,img,box,label,hash:null});switchTab(section.id,section.tabs[0].key);
 img.oncontextmenu=e=>{e.preventDefault();const r=img.getBoundingClientRect(),hash=stages.get(section.id).hash;begin({chapter:section.title,quote:'',kind:'image',anchor_json:{block:section.cards[0].block,hash,x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}},section.title);};
 }
 for(const card of section.cards){const b=doc.content.blocks.find(b=>b.id===card.block),node=make('article',undefined,'dim-card'),words=make('div',b.text,'annotatable');if(b.decisions?.length){words.classList.add('decision-grid');words.replaceChildren(...b.decisions.map(decisionNode));node.className='decision-block';}else{node.append(make('h3',b.label||b.chapter,'dim-badge dim-'+(b.tone||'总览')));if(b.rich){words.classList.add('rich');words.replaceChildren(richNode(b.rich));}}node.append(words);words.id=b.id;selectText(words,b,node);
 if(!b.rich)for(const p of b.previews)node.append(button(p.label,()=>{switchTab(p.section,p.tab);document.getElementById(p.section)?.scrollIntoView();},'preview-chip'));node.onclick=e=>{if(e.target.tagName==='BUTTON'||getSelection()?.toString())return;const s=stages.get(section.id),f=card.focus;if(s&&f){s.box.hidden=false;for(const [prop,key] of [['left','x'],['top','y'],['width','w'],['height','h']])s.box.style[prop]=f[key]+'%';s.label.textContent=f.label||b.chapter;}};(section.tabs.length?right:outer).append(node);}
 return outer;
}
async function review(){doc=await api(location.pathname.startsWith('/review/')?'/api/docs/by-code?code='+encodeURIComponent(location.pathname.slice(8)):'/api/docs/'+new URLSearchParams(location.search).get('id'));$('.top-tip').hidden=!!doc.is_archived;$('#title').textContent=doc.title+' · '+doc.version;$('#collapse').hidden=$('#notes').hidden=false;const pref=await api('/api/preferences');applyCollapsed(pref.collapsed);
 const shell=make('div',undefined,'shell'),toc=make('nav',undefined,'toc'),main=make('main',undefined,'doc-main'),hero=make('div',undefined,'hero');const heroText=make('div',undefined,'hero-text');heroText.append(make('h1',doc.content.heading||doc.project_code+' '+doc.version+' · '+doc.title),make('p',doc.content.intro||'先看页面总览，再逐模块审阅。选中文字添加修改意见；图片右键可定位批注。'));const heroMeta=make('div',undefined,'hero-meta');heroMeta.append(make('span','编号：'),codeText(doc),make('span',doc.is_archived?'本轮已冻结，可前往历史归档下载快照':'全部批注闭环后自动冻结并归档至 /archives'));heroText.append(heroMeta);
 const right=make('div',undefined,'hero-right hero-pills');right.append(make('span',doc.version,'hero-pill'));right.append(doc.is_archived?make('span','已归档 · 只读','hero-pill gray'):button('复制交接指令',()=>copy(handoff(doc)),'handoff-action'));hero.append(heroText,right);main.append(hero);

 for(const s of doc.content.sections){const a=make('a',s.nav||s.title);a.href='#'+s.id;toc.append(a);main.append(sectionView(s));}const meta=make('div',undefined,'toc-meta');for(const line of doc.content.metadata||[])meta.append(make('div',line));meta.append(make('div','托管方式：受控 PRD 中心'));toc.append(meta);shell.append(toc,main);root.replaceChildren(shell);notes();
 for(const a of doc.content.assets){const image=new Image();image.src=a.url;}
 let activeFrame=0;const activate=()=>{if(activeFrame)return;activeFrame=requestAnimationFrame(()=>{activeFrame=0;const sections=[...document.querySelectorAll('.prd-section')];// Anchor scrolling adds root padding and section margin; allow 2px for rounding.
 const padding=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0;
 const current=sections.filter(s=>s.getBoundingClientRect().top<=padding+(parseFloat(getComputedStyle(s).scrollMarginTop)||0)+2).at(-1)||sections[0];for(const a of toc.querySelectorAll('a')){const active=a.hash==='#'+current?.id;a.classList.toggle('is-active',active);if(active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');}});};window.addEventListener('scroll',activate,{passive:true});activate();syncSticky();
}
let settings={cli_name:'spec-cli',app_name:'Spec Center'};
function codeText(d){const code=make('code',d.full_code,'copy-code');code.tabIndex=0;code.setAttribute('role','button');code.setAttribute('aria-label','复制编号 '+d.full_code);code.onclick=e=>{e.preventDefault();e.stopPropagation();copy(d.full_code);};code.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();copy(d.full_code);}};return code;}
function handoff(d){
 const command=settings.cli_name;
 const instructions=[`请按顺序更新 PRD（${d.full_code}）：`,`1. 运行 ${command} guide 获取最新 PRD 结构规范与字段示例（不要猜测格式）。`,`2. 运行 ${command} pull ${d.full_code} 将当前原稿 draft.json 与未处理批注 annotations.json 拉取到本地目录 ./${d.full_code}/。`,`3. 基于拉取到的 ./${d.full_code}/draft.json 与 annotations.json 中的 open 批注修改出下一轮新稿（保留旧轮，严禁覆盖）。`,`4. 运行 ${command} publish ./${d.full_code}/draft.json --base-rev R${d.rev} 校验并发布新轮次；若报错请按提示修正后再发。`,`5. 确认发布成功后，运行 ${command} resolve ${d.full_code} --ids <已处理的批注ID,逗号分隔> --note "<处理结论>"，并把新链接发我审阅。`].join('\n');
 return instructions;
}
async function copy(value){
 try{await navigator.clipboard.writeText(value);toast('已复制');}
 catch{toast('复制失败，请选择文本后复制',true);const box=make('textarea');box.value=value;box.readOnly=true;box.ariaLabel='复制失败，请选择文本后复制';const dialog=make('dialog',undefined,'copy-fallback');dialog.append(make('p','请选择文本后复制'),box,button('关闭',()=>{dialog.close();dialog.remove();}));dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();box.focus();box.select();}
}
async function home(){
 root.replaceChildren(make('div','加载中…','home-skeleton'));
 const [projects,docs]=await Promise.all([api('/api/projects'),api('/api/docs')]);
 const toolbar=make('div',undefined,'home-toolbar'),count=make('h1','全部 PRD'),project=make('select'),status=make('select'),search=make('input'),group=make('input');
 project.ariaLabel='项目筛选';status.ariaLabel='状态筛选';search.ariaLabel='搜索 PRD';search.placeholder='搜索 PRD';group.type='checkbox';
 for(const [sel,options] of [[project,[['','全部项目'],...projects.map(p=>[p.project_code,p.name])]], [status,[['','全部状态'],['pending_review','待审'],['approved','已定稿'],['launched','已上线']]]])for(const [value,label] of options){const o=make('option',label);o.value=value;sel.append(o);}
 const label=make('label','按项目分组');label.prepend(group);label.hidden=docs.length<=10;
 toolbar.append(count,project,status,search,label);
 const grid=make('div',undefined,'knowledge-grid'),container=make('main',undefined,'home-main');
 const render=()=>{
  grid.replaceChildren();
  const rows=docs.filter(d=>(!project.value||d.project_code===project.value)&&(!status.value||d.status===status.value)&&[d.title,d.full_code].join(' ').toLowerCase().includes(search.value.toLowerCase()));
  count.textContent='全部 PRD · '+rows.length;
  if(!rows.length){grid.append(make('p',docs.length?'暂无匹配结果，请调整筛选条件':'暂无 PRD，新版本发布后自动入列','home-empty'));return;}
  const ordered=group.checked?[...rows].sort((a,b)=>a.project_code.localeCompare(b.project_code)):rows;let prev;
  for(const d of ordered){
   if(group.checked&&d.project_code!==prev){grid.append(make('h2',d.project_code,'group-title'));prev=d.project_code;}
   const card=make('article',undefined,'knowledge-card'),link=make('a',undefined,'cover-link');link.href='/review/'+d.full_code;
   const cover=make('div',undefined,'card-cover tone-'+(d.id%5));cover.append(make('span',d.project_code,'cover-project'),make('strong',d.title,'cover-title'),make('span',d.version,'cover-version'),make('span','PRD','cover-mark'));
   link.append(cover,make('h2',d.title));card.append(link,codeText(d));
   const meta=make('div',undefined,'card-meta'),badge=make('span',{pending_review:'待审',approved:'已定稿',launched:'已上线'}[d.status],'status-badge '+d.status);
   cover.append(badge);meta.append(make('span','待改意见 '+d.open_count));card.append(meta,make('small',d.imported_at.slice(0,10)+' 更新'));grid.append(card);
  }
  if(rows.length===1){const placeholder=make('div','新版本自动入列','card-placeholder');placeholder.setAttribute('aria-disabled','true');grid.append(placeholder);}
 };
 project.onchange=status.onchange=group.onchange=render;search.oninput=render;container.append(toolbar,grid);root.replaceChildren(container);render();
}async function archives(){const heading=make('header',undefined,'hero');heading.append(make('h1','历史归档'),make('p','查阅已冻结的版本与批注，下载对应审阅记录。'));root.replaceChildren(heading);const rows=await api('/api/archives');if(!rows.length)root.append(make('p','暂无归档版本'));for(const d of rows){const box=make('article',undefined,'listing');const reviewLink=make('a','查看只读原稿');reviewLink.href='/review?id='+d.id;box.append(reviewLink,make('h2',d.project_code+' '+d.version+' · '+d.title),button('查看批注及结论',async()=>{const data=await api('/api/archives?doc_id='+d.id);const list=make('div');for(const a of data.annotations)list.append(make('h3','#'+a.num+' '+a.chapter),make('blockquote',a.quote),make('p',a.comment),make('p',a.resolution_note||'归档时未处理'));box.append(list);}));for(const format of ['json','md']){const a=make('a',' 下载 '+format.toUpperCase());a.href='/api/archives?doc_id='+d.id+'&format='+format;box.append(a);}root.append(box);}}
async function load(){try{settings=await api('/api/config');document.title=settings.app_name;await(location.pathname.startsWith('/review')?review():location.pathname==='/archives'?archives():home());$('#feedback').classList.remove('is-show');}catch(e){showError(e);root.replaceChildren(button('重试',load));}}load();
