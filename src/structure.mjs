// A fixed DOM vocabulary; source attributes, styles and executable elements never survive.
export const attr=(n,k)=>n?.attrs?.find(a=>a.name===k)?.value||'';
export const has=(n,c)=>attr(n,'class').split(/\s+/).includes(c);
export function all(n,p){const out=[];if(!n)return out;function visit(x){if(p(x))out.push(x);for(const c of x.childNodes||[])visit(c);}visit(n);return out;}
export const plain=n=>!n?'':['script','style'].includes(n.tagName)?'':n.nodeName==='#text'?n.value:(n.childNodes||[]).map(plain).join('');
export const first=(n,c)=>all(n,x=>has(x,c))[0];
export function rich(n){
 if(n.nodeName==='#text')return {text:n.value};
 if(['script','style','iframe','object','template','svg'].includes(n.tagName))return null;
 const children=(n.childNodes||[]).map(rich).filter(Boolean);
 if(attr(n,'data-preview-sec')||attr(n,'data-scroll-target'))return {tag:'preview',section:attr(n,'data-preview-sec')||attr(n,'data-scroll-target'),tab:attr(n,'data-preview-tab'),children};
 return {tag:['ul','ol','li','p','strong','em','code','br','table','thead','tbody','tr','th','td'].includes(n.tagName)?n.tagName:'span',children};
}
export function details(tree,section,node){
 const head=first(node,'sec-head');section.tierMod=has(first(head,'tier-pill'),'is-mod');section.tier=plain(first(head,'tier-pill')).trim();section.subtitle=plain(first(head,'sec-sub')).trim();
 const link=all(tree,n=>n.tagName==='a'&&attr(n,'href')==='#'+section.id)[0];section.nav=plain(link).trim()||section.title;
}
export function blockDetails(node){
 const parent=node.parentNode,badge=first(parent,'dim-badge');
 const decisions=all(node,n=>has(n,'decision-card')).map(n=>({number:plain(first(n,'decision-no')).trim(),title:plain(all(n,x=>x.tagName==='h3')[0]).trim(),recommendation:plain(first(n,'decision-rec')).trim(),reason:plain(first(n,'decision-reason')).trim(),options:all(n,x=>has(x,'decision-opt')).map(x=>({text:plain(x).trim(),recommended:has(x,'is-rec')}))}));
 return {rich:rich(node),label:plain(badge).trim(),tone:['交互','UI','状态','产品逻辑'].find(c=>has(badge,'dim-'+c))||'总览',...(decisions.length?{decisions}:{})};
}
export function documentDetails(tree){const hero=first(tree,'doc-hero');return {heading:plain(all(hero,n=>n.tagName==='h1')[0]).trim(),intro:plain(all(hero,n=>n.tagName==='p')[0]).trim(),metadata:(first(tree,'toc-meta')?.childNodes||[]).filter(n=>n.tagName).map(n=>plain(n).trim())};}