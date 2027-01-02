// Coordinates use the rendered image bounds, which include lightbox translation/scale.
export function imageNotes({img,host,button,context,notes,begin}){
 let enabled=false,start=null,preview=null,suppressClick=false;
 const layer=document.createElement('div');layer.className='image-note-layer';host.append(layer);
 const point=e=>{const r=img.getBoundingClientRect();return {x:Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))};};
 const position=(node,a)=>{const r=img.getBoundingClientRect(),h=host.getBoundingClientRect();Object.assign(node.style,{left:r.left-h.left+a.x*r.width+'px',top:r.top-h.top+a.y*r.height+'px',width:(a.w||0)*r.width+'px',height:(a.h||0)*r.height+'px'});};
 const stop=()=>{enabled=false;start=null;preview?.remove();preview=null;host.classList.remove('image-selecting');button.textContent='+ 图片批注';};
 const paint=()=>{layer.replaceChildren();const c=context();button.hidden=!c||c.readonly;if(!c)return;for(const ann of notes().filter(a=>a.kind==='image'&&a.status==='open'&&a.anchor_json.hash===c.hash&&a.anchor_json.block===c.block)){const n=document.createElement('button');n.className='image-note-region';n.textContent='#'+ann.num;n.onclick=e=>{e.stopPropagation();if(!c.readonly)begin(null,ann.quote,ann);};position(n,ann.anchor_json);layer.append(n);}};
 button.onclick=e=>{e.stopPropagation();if(enabled){stop();return;}if(!context()||context().readonly)return;enabled=true;host.classList.add('image-selecting');button.textContent='请在图上拖拽框选区域，Esc 取消';};
 host.addEventListener('click',e=>{if(enabled||suppressClick){suppressClick=false;e.preventDefault();e.stopImmediatePropagation();}},true);
 host.addEventListener('dblclick',e=>{if(enabled){e.preventDefault();e.stopImmediatePropagation();}},true);
 host.addEventListener('pointerdown',e=>{if(!enabled||e.button!==0)return;e.preventDefault();e.stopImmediatePropagation();start=point(e);host.setPointerCapture(e.pointerId);preview=document.createElement('div');preview.className='image-note-region';layer.append(preview);},true);
 host.addEventListener('pointermove',e=>{if(!start)return;e.preventDefault();e.stopImmediatePropagation();const end=point(e);position(preview,{x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)});},true);
 host.addEventListener('pointerup',e=>{if(!start)return;e.preventDefault();e.stopImmediatePropagation();const end=point(e),c=context(),a={block:c.block,hash:c.hash,x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)};if(a.w<.005||a.h<.005){delete a.w;delete a.h;}start=null;preview?.remove();preview=null;const desc=c.label+' · '+Object.entries(a).filter(([k])=>['x','y','w','h'].includes(k)).map(([k,v])=>k+':'+Math.round(v*100)+'%').join(', ');suppressClick=true;stop();begin({chapter:c.chapter,quote:'',kind:'image',anchor_json:a},desc);},true);
 host.addEventListener('pointercancel',stop);
 document.addEventListener('keydown',e=>{if(enabled&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop();}},true);
 document.addEventListener('image-notes-changed',()=>{stop();paint();});img.addEventListener('load',paint);window.addEventListener('resize',paint);
 button.hidden=true;return {paint,stop};
}
