import {identity} from './identity.mjs';
export function validate(draft,contract){
 const warnings=[],errors=[],add=(path,code)=>errors.push({path,code}),limits=contract.limits;
 let nodes=0;
 function walk(v,p='',depth=0){
  if(++nodes>limits.nodes||depth>limits.depth){add(p,'COMPLEXITY_LIMIT');return;}
  if(typeof v==='string'){
   if(v.length>limits.text&&!p.endsWith('/data'))add(p,'TEXT_LIMIT');
   if(!p.endsWith('/data')&&/(?:https?:\/\/|javascript:|data:|<\s*script\b|\bon\w+\s*=)/i.test(v))add(p,'UNSAFE_TEXT');
  }else if(Array.isArray(v)){for(let i=0;i<v.length;i++)walk(v[i],p+'/'+i,depth+1);}
  else if(v&&typeof v==='object')for(const k of Object.keys(v)){
   const q=p+'/'+k.replaceAll('~','~0').replaceAll('/','~1');
   if(['__proto__','prototype','constructor'].includes(k))add(q,'FORBIDDEN_KEY');
   walk(v[k],q,depth+1);
  }
 }
 const object=(v,shape,p)=>{
  if(!v||Array.isArray(v)||typeof v!=='object'){add(p,'OBJECT_REQUIRED');return false;}
  for(const k of Object.keys(v))if(!contract.fields[shape].includes(k))add(p+'/'+k,'UNKNOWN_FIELD');return true;
 };
 const string=(v,p,empty=false)=>{if(typeof v!=='string'||(!empty&&!v.trim()))add(p,'STRING_REQUIRED');};
 const array=(v,p,optional=false)=>{if(v===undefined&&optional)return [];if(!Array.isArray(v)){add(p,'ARRAY_REQUIRED');return [];}if(v.length>10000)add(p,'ARRAY_LIMIT');return v;};
 walk(draft);
 if(!object(draft,'draft',''))return {ok:false,errors};
 for(const k of contract.required.filter(k=>draft.schema_version!=='v2.0'||!['project','version'].includes(k)))if(!Object.hasOwn(draft,k))add('/'+k,'REQUIRED');
 if(!contract.versions[draft.schema_version]?.compatible)add('/schema_version','UNSUPPORTED_SCHEMA');
 if(draft.schema_version==='v2.0'){
 const project=draft.project_code??draft.project,version=draft.system_version??draft.version;
 if(!/^[A-Z][A-Z0-9_-]{1,30}$/.test(project||'')||!/^V\d+\.\d+\.\d+$/.test(version||''))add('/project','INVALID_IDENTITY');
 if((draft.project_code&&draft.project&&draft.project_code!==draft.project)||(draft.system_version&&draft.version&&draft.system_version!==draft.version))add('/project','ALIAS_CONFLICT');
 if(!Number.isSafeInteger(draft.rev)||draft.rev<1)add('/rev','INVALID_REV');
 if(!['baseline','iteration'].includes(draft.doc_type))add('/doc_type','INVALID_TYPE');
 if(draft.doc_type==='baseline'){if(draft.seq!==null)add('/seq','INVALID_SEQ');if(!/^[a-f0-9]{7,40}$/i.test(draft.code_sha||''))add('/code_sha','BASELINE_SHA_REQUIRED');}
 else if(!/^(?!000|999)\d{3}$/.test(draft.seq||''))add('/seq','INVALID_SEQ');
 }else try{identity(draft.project,draft.version,draft.seq,draft.rev);}catch{add('/project','INVALID_IDENTITY');}
 string(draft.title,'/title');
 if(!object(draft.content,'content','/content'))return {ok:false,errors};
 const c=draft.content,blocks=array(c.blocks,'/content/blocks'),sections=array(c.sections,'/content/sections'),assets=array(c.assets,'/content/assets',true);
 if(!blocks.length)add('/content/blocks','NONEMPTY_REQUIRED');if(!sections.length)add('/content/sections','NONEMPTY_REQUIRED');
 const ids=new Set(),sids=new Set(),hashes=new Set();
 const unique=(set,v,p)=>{string(v,p);if(set.has(v))add(p,'DUPLICATE_ID');set.add(v);};
 assets.forEach((a,i)=>{const p='/content/assets/'+i;if(!object(a,'asset',p))return;if(!/^[a-f0-9]{64}$/.test(a.hash))add(p+'/hash','INVALID_HASH');unique(hashes,a.hash,p+'/hash');if(typeof a.data!=='string'||!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(a.data))add(p+'/data','INVALID_IMAGE');});
 for(const k of ['heading','intro'])if(c[k]!==undefined)string(c[k],'/content/'+k,true);
 array(c.metadata,'/content/metadata',true).forEach((v,i)=>string(v,'/content/metadata/'+i,true));
 const rich=(r,p,depth=0)=>{
  if(depth>32){add(p,'COMPLEXITY_LIMIT');return;}
  if(!object(r,'rich',p))return;
  if(Object.hasOwn(r,'text')){string(r.text,p+'/text',true);if(Object.keys(r).length!==1)add(p,'INVALID_RICH');return;}
  if(!contract.tags.includes(r.tag))add(p+'/tag','INVALID_TAG');
  array(r.children,p+'/children').forEach((v,i)=>rich(v,p+'/children/'+i,depth+1));
 };
 blocks.forEach((b,i)=>{
  const p='/content/blocks/'+i;if(!object(b,'block',p))return;unique(ids,b.id,p+'/id');string(b.chapter,p+'/chapter');string(b.text,p+'/text',true);
  if(b.rich!==undefined){rich(b.rich,p+'/rich');const plain=r=>typeof r?.text==='string'?r.text:(r?.children||[]).map(plain).join('');if(plain(b.rich).replace(/\s/g,'')!==b.text.replace(/\s/g,''))add(p+'/rich','RICH_TEXT_MISMATCH');}
  if(b.engineering!==undefined&&typeof b.engineering!=='boolean')add(p+'/engineering','BOOLEAN_REQUIRED');for(const k of ['label','tone'])if(b[k]!==undefined)string(b[k],p+'/'+k,true);
  array(b.images,p+'/images',true).forEach((h,j)=>{if(!hashes.has(h))add(p+'/images/'+j,'UNKNOWN_ASSET');});
  array(b.previews,p+'/previews',true).forEach((v,j)=>{if(object(v,'preview',p+'/previews/'+j))for(const k of ['section','tab','label'])string(v[k],p+'/previews/'+j+'/'+k,k!=='section');});
  array(b.decisions,p+'/decisions',true).forEach((v,j)=>{
   const q=p+'/decisions/'+j;if(!object(v,'decision',q))return;
   for(const k of ['number','title','recommendation','reason'])string(v[k],q+'/'+k,true);
   array(v.options,q+'/options').forEach((o,n)=>{if(object(o,'option',q+'/options/'+n)){string(o.text,q+'/options/'+n+'/text',true);if(typeof o.recommended!=='boolean')add(q+'/options/'+n+'/recommended','BOOLEAN_REQUIRED');}});
  });
 });
 sections.forEach((s,i)=>{
  const p='/content/sections/'+i;if(!object(s,'section',p))return;unique(sids,s.id,p+'/id');string(s.title,p+'/title');
  for(const k of ['tier','subtitle','nav'])if(s[k]!==undefined)string(s[k],p+'/'+k,true);
  if(s.tierMod!==undefined&&typeof s.tierMod!=='boolean')add(p+'/tierMod','BOOLEAN_REQUIRED');
  array(s.tabs,p+'/tabs',true).forEach((t,j)=>{const q=p+'/tabs/'+j;if(object(t,'tab',q)){string(t.key,q+'/key');string(t.label,q+'/label');if(t.hash!==null&&!hashes.has(t.hash))add(q+'/hash','UNKNOWN_ASSET');}});
  array(s.cards,p+'/cards').forEach((card,j)=>{
   const q=p+'/cards/'+j;if(card.focus&&(card.focus.x+card.focus.w>100||card.focus.y+card.focus.h>100))add(q+'/focus','INVALID_GEOMETRY');if(!object(card,'card',q))return;if(card.focus?.tab!==undefined&&!s.tabs?.some(t=>t.key===card.focus.tab))add(q+'/focus/tab','UNKNOWN_TAB');if(!ids.has(card.block))add(q+'/block','UNKNOWN_BLOCK');
   if(card.focus!==undefined&&card.focus!==null&&object(card.focus,'focus',q+'/focus'))for(const k of ['x','y','w','h'])if(!Number.isFinite(card.focus[k])||card.focus[k]<0||card.focus[k]>100)add(q+'/focus/'+k,'INVALID_GEOMETRY');
  });
 });
 sections.forEach((s,i)=>{if(s.tabs?.some(t=>t.hash)&&!s.cards?.some(c=>c.focus))warnings.push({path:'/content/sections/'+i,code:'IMAGE_WITHOUT_FOCUS'});});
 return {ok:errors.length===0,errors,...(warnings.length?{warnings}:{})};
}