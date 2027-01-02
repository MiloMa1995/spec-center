const compact=s=>s.replace(/\s/g,'');
function textNodes(root){const out=[],walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('.hl-num')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});let n;while((n=walker.nextNode()))out.push(n);return out;}
export function selectionBubble(words,block,begin){
 const show=()=>{const sel=getSelection();if(!sel||sel.isCollapsed||!words.contains(sel.anchorNode)||!words.contains(sel.focusNode))return;
 const range=sel.getRangeAt(0),selected=range.cloneContents();selected.querySelectorAll('.hl-num').forEach(n=>n.remove());const needle=compact(selected.textContent);if(!needle)return;const pre=range.cloneRange();pre.selectNodeContents(words);pre.setEnd(range.startContainer,range.startOffset);const fragment=pre.cloneContents();fragment.querySelectorAll('.hl-num').forEach(n=>n.remove());const approximate=compact(fragment.textContent).length,hay=compact(block.text);let at=hay.indexOf(needle,Math.max(0,approximate-2));if(at<0)at=hay.indexOf(needle);if(at<0){const notice=document.createElement('div');notice.className='sel-float-btn is-open';notice.setAttribute('role','alert');notice.textContent='正文与富文本锚点不一致，请重新选择或使用图片批注';notice.style.left='8px';notice.style.top='70px';document.body.append(notice);setTimeout(()=>notice.remove(),4000);return;}
 const indices=[];for(let i=0;i<block.text.length;i++)if(!/\s/.test(block.text[i]))indices.push(i);const start=indices[at],end=indices[at+needle.length-1]+1,quote=block.text.slice(start,end),rect=range.getBoundingClientRect();document.querySelector('#selection-add')?.remove();
 const add=document.createElement('button');add.type='button';add.id='selection-add';add.className='sel-float-btn is-open';add.textContent='+ 修改意见';add.onpointerdown=e=>e.preventDefault();add.onclick=()=>{begin({chapter:block.chapter,quote,kind:'text',anchor_json:{block:block.id,start,end}},quote);add.remove();};document.body.append(add);const width=add.offsetWidth;add.style.left=Math.max(8,Math.min(innerWidth-width-8,rect.left+rect.width/2-width/2))+'px';add.style.top=Math.max(8,Math.min(innerHeight-38,rect.top-38))+'px';
 };
 words.addEventListener('mouseup',show);words.addEventListener('keyup',show);
}
for(const type of ['scroll','resize'])window.addEventListener(type,()=>{const add=document.querySelector('#selection-add'),sel=getSelection();if(!add||!sel?.rangeCount)return;const rect=sel.getRangeAt(0).getBoundingClientRect();add.style.left=Math.max(8,Math.min(innerWidth-add.offsetWidth-8,rect.left+rect.width/2-add.offsetWidth/2))+'px';add.style.top=Math.max(8,Math.min(innerHeight-38,rect.top-38))+'px';},{passive:true});
document.addEventListener('selectionchange',()=>{if(getSelection()?.isCollapsed)document.querySelector('#selection-add')?.remove();});
export function paintHighlights(doc,open){
 for(const words of document.querySelectorAll('.annotatable')){
 words.querySelectorAll('.hl-num').forEach(n=>n.remove());words.querySelectorAll('mark.prd-hl').forEach(n=>n.replaceWith(...n.childNodes));words.normalize();
 const block=doc.content.blocks.find(b=>b.id===words.id);if(!block)continue;
 const nodes=textNodes(words),positions=[];for(const node of nodes)for(let i=0;i<node.length;i++)if(!/\s/.test(node.data[i]))positions.push({node,offset:i});
 const cuts=new Map();
 for(const ann of doc.annotations.filter(a=>a.kind==='text'&&a.status==='open'&&a.anchor_json.block===block.id)){
 const a=ann.anchor_json;if(block.text.slice(a.start,a.end)!==ann.quote)continue;
 const start=compact(block.text.slice(0,a.start)).length,length=compact(ann.quote).length;if(!length||!positions[start]||!positions[start+length-1])continue;
 // Check visible text before marking: stale or unsupported render mappings remain readable.
 const rendered=positions.slice(start,start+length).map(p=>p.node.data[p.offset]).join('');if(rendered!==compact(ann.quote))continue;
 const grouped=new Map();for(const p of positions.slice(start,start+length)){const span=grouped.get(p.node)||{start:p.offset,end:p.offset+1};span.end=p.offset+1;grouped.set(p.node,span);}
 for(const [node,span] of grouped){const list=cuts.get(node)||[];list.push({...span,ann,last:node===positions[start+length-1].node});cuts.set(node,list);}
 }
 for(const [node,spans] of cuts){const bounds=[...new Set([0,node.length,...spans.flatMap(s=>[s.start,s.end])])].sort((a,b)=>a-b),frag=document.createDocumentFragment();for(let i=0;i<bounds.length-1;i++){const start=bounds[i],end=bounds[i+1],active=spans.filter(s=>s.start<=start&&s.end>=end);const text=document.createTextNode(node.data.slice(start,end));if(!active.length){frag.append(text);continue;}const mark=document.createElement('mark');mark.className='prd-hl';mark.dataset.annotation=String(active[0].ann.id);mark.tabIndex=0;mark.setAttribute('role','button');mark.setAttribute('aria-label','修改意见 #'+active.map(s=>s.ann.num).join(', '));mark.append(text);const click=e=>{e?.stopPropagation();open(active[0].ann);};mark.onclick=click;mark.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();click(e);}};frag.append(mark);for(const s of active.filter(s=>s.last&&s.end===end)){const badge=document.createElement('span');badge.className='hl-num';badge.textContent=String(s.ann.num);badge.tabIndex=0;badge.setAttribute('role','button');badge.setAttribute('aria-label','编辑意见 #'+s.ann.num);badge.onclick=e=>{e.stopPropagation();open(s.ann);};badge.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();open(s.ann);}};frag.append(badge);}}
 node.replaceWith(frag);
 }
 }
}