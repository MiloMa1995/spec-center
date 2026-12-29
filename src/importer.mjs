import {publishContent} from './revisions.mjs';
import {details,blockDetails,documentDetails} from './structure.mjs';
import fs from 'node:fs';import {parse} from 'parse5';import {randomUUID} from 'node:crypto';import {sha,writeFile,text,fail,now} from './store.mjs';
const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value||'';
function walk(n,fn){fn(n);for(const c of n.childNodes||[])walk(c,fn);}
const content=n=>{if(['script','style'].includes(n.tagName))return '';return n.nodeName==='#text'?n.value:(n.childNodes||[]).map(content).join('')+(['li','p','h3'].includes(n.tagName)?'\n':'');};
export function readPrd(store,source,meta){
 for(const k of ['project','name','version','title'])text(meta[k],200);if(!/^[A-Z][A-Z0-9_-]{1,30}$/.test(meta.project))fail(400,'PROJECT_CODE');
 const bytes=fs.readFileSync(source);if(bytes.length>16*1024*1024)fail(413,'SOURCE_LIMIT');const before=sha(bytes),html=bytes.toString('utf8'),assets=[],mapping=new Map();
 // Extract only literal image data; input JavaScript is never evaluated.
 for(const m of html.matchAll(/data:image\/([a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)/g)){
 const mime=m[1].toLowerCase(),raw=m[2].replace(/\s/g,''),b=Buffer.from(raw,'base64');
 if(b.toString('base64')!==raw||b.length>8*1024*1024)fail(400,'INVALID_IMAGE');
 const ext=mime==='png'&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':(mime==='jpeg'||mime==='jpg')&&b[0]===255&&b[1]===216&&b[2]===255?'jpg':mime==='gif'&&/^GIF8[79]a/.test(b.toString('ascii',0,6))?'gif':mime==='webp'&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'webp':null;
 if(!ext)fail(400,'INVALID_IMAGE');const hash=sha(b),rel='assets/'+hash+'.'+ext;
 if(fs.existsSync(store.file(rel))){if(sha(fs.readFileSync(store.file(rel)))!==hash)fail(409,'ASSET_INTEGRITY');}else writeFile(store.file(rel),b);
 const asset={hash,ext,url:'/'+rel,mime:'image/'+(ext==='jpg'?'jpeg':ext),bytes:b.length};assets.push(asset);mapping.set(m[0],asset);
 }
 const residual=html.replace(/data:image\/([a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)/g,'');if(/data:image/i.test(residual))fail(400,'IMAGE_RESIDUAL');
 const named={};for(const [literal,a] of mapping){const at=html.indexOf(literal);const prefix=html.slice(Math.max(0,at-100),at);const key=prefix.match(/['"]?([a-zA-Z][\w-]*)['"]?\s*:\s*['"]$/);if(key)named[key[1]]=a.hash;}
 const tree=parse(html),sections=[],blocks=[];let serial=0;
 walk(tree,n=>{if(n.tagName!=='section')return;const section={id:attr(n,'id')||'section-'+sections.length,title:'',tabs:[],cards:[]};sections.push(section);
 walk(n,c=>{if(c.tagName==='h2'&&!section.title)section.title=content(c).trim();if(c.tagName==='button'&&attr(c,'data-tab-id'))section.tabs.push({key:attr(c,'data-tab-id'),label:content(c).trim(),hash:named[attr(c,'data-tab-id')]||null});
 if(attr(c,'data-chapter')){
 const block={id:'b'+(++serial),chapter:attr(c,'data-chapter'),text:content(c).trim(),...blockDetails(c),images:[...new Set(section.tabs.map(t=>t.hash).filter(Boolean))],previews:[]};
 walk(c,p=>{if(attr(p,'data-preview-sec')||attr(p,'data-scroll-target'))block.previews.push({section:attr(p,'data-preview-sec')||attr(p,'data-scroll-target'),tab:attr(p,'data-preview-tab'),label:content(p)});});
 const parent=c.parentNode;let focus=null;try{focus=JSON.parse(attr(parent,'data-focus')||'null');}catch{}if(focus&&!['x','y','w','h'].every(k=>Number.isFinite(focus[k])&&focus[k]>=0&&focus[k]<=100))focus=null;
 blocks.push(block);section.cards.push({block:block.id,focus});
 }});details(tree,section,n);if(!section.cards.length){const block={id:"b"+(++serial),chapter:section.title||meta.title,text:content(n).trim(),images:[],previews:[]};blocks.push(block);section.cards.push({block:block.id,focus:null});}
 });
 if(!blocks.length){const block={id:'b1',chapter:meta.title,text:content(tree).trim(),images:assets.map(a=>a.hash),previews:[]};blocks.push(block);sections.push({id:'overview',title:meta.title,tabs:assets.map((a,i)=>({key:String(i),label:'图片 '+(i+1),hash:a.hash})),cards:[{block:block.id,focus:null}]});}
 const output={...documentDetails(tree),sections,blocks,assets:[...new Map(assets.map(a=>[a.hash,a])).values()]};
 if(/data:image/.test(JSON.stringify(output)))fail(400,'IMAGE_RESIDUAL');
 if(sha(fs.readFileSync(source))!==before)fail(409,'SOURCE_CHANGED');
 return {output,before,bytes,assets};
}
export function importPrd(store,source,meta){
 const {output,before,bytes,assets}=readPrd(store,source,meta);
 const result=publishContent(store,output,{...meta,seq:meta.seq||'001',rev:meta.rev||'R1',source_sha256:before},meta.baseRev);
 return {...result,source_sha256:before,source_bytes:bytes.length,document_bytes:Buffer.byteLength(JSON.stringify(output)),image_occurrences:assets.length,unique_assets:output.assets.length};
}
export function refreshPrd(){fail(409,'IMMUTABLE_REVISION');}