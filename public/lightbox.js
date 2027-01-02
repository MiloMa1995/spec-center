export function initLightbox(assets,annotations){
 const $=s=>document.querySelector(s),dialog=$('#lightbox'),stage=$('#light-stage'),img=$('#light-image');
 let noteController;let index=0,scale=1,fitScale=1,x=0,y=0,drag=null,fitMode=true,frame=0;
 function paint(){frame=0;img.style.transform=`translate(${x}px,${y}px) scale(${scale})`;$('#zoom-value').textContent=Math.round(scale*100)+'%';stage.classList.toggle('dragging',!!drag);noteController?.paint();}
 function update(){if(!frame)frame=requestAnimationFrame(paint);}
 function fit(){if(!img.naturalWidth)return;const w=stage.clientWidth,h=stage.clientHeight;fitScale=Math.min(1,w/img.naturalWidth,(w<=600?Infinity:h/img.naturalHeight));scale=fitScale;x=(w-img.naturalWidth*scale)/2;y=Math.max(0,(h-img.naturalHeight*scale)/2);fitMode=true;update();}
 function zoom(value,cx=stage.clientWidth/2,cy=stage.clientHeight/2){const next=Math.min(3,Math.max(.5,value)),ratio=next/scale;x=cx-(cx-x)*ratio;y=cy-(cy-y)*ratio;scale=next;fitMode=false;update();}
 function original(){scale=1;x=Math.max(0,(stage.clientWidth-img.naturalWidth)/2);y=0;fitMode=false;update();}
 if(annotations){const button=document.createElement('button');button.textContent='+ 图片批注';dialog.querySelector('.light-tools').append(button);noteController=annotations.imageNotes({...annotations,img,host:stage,button,context:()=>annotations.context(assets()[index]?.hash)});dialog.addEventListener('close',()=>noteController.stop());}
 function open(i){noteController?.stop();const list=assets();if(!list.length)return;index=(i+list.length)%list.length;drag=null;fitMode=true;img.onload=()=>{if(fitMode)fit();};img.src=list[index].url;if(!dialog.open)dialog.showModal();if(img.complete)fit();}
 $('#prev').onclick=()=>open(index-1);$('#next').onclick=()=>open(index+1);
 $('#zoom-in').onclick=()=>zoom(scale*1.2);$('#zoom-out').onclick=()=>zoom(scale/1.2);$('#zoom-reset').onclick=original;$('#zoom-fit').onclick=fit;$('#light-close').onclick=()=>dialog.close();
 stage.addEventListener('wheel',e=>{e.preventDefault();if(e.ctrlKey||Math.abs(e.deltaY)>0){const r=stage.getBoundingClientRect();zoom(scale*Math.exp(-e.deltaY*.002),e.clientX-r.left,e.clientY-r.top);}}, {passive:false});
 stage.ondblclick=e=>{e.preventDefault();if(fitMode)original();else fit();};
 stage.onpointerdown=e=>{if(e.button!==0)return;drag={id:e.pointerId,cx:e.clientX,cy:e.clientY,x,y};stage.setPointerCapture(e.pointerId);e.preventDefault();update();};
 stage.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;x=drag.x+e.clientX-drag.cx;y=drag.y+e.clientY-drag.cy;update();};
 const release=()=>{drag=null;update();};stage.onpointerup=release;stage.onpointercancel=release;stage.onlostpointercapture=release;
 document.addEventListener('keydown',e=>{if(!dialog.open)return;if(e.key==='ArrowRight'){e.preventDefault();open(index+1);}if(e.key==='ArrowLeft'){e.preventDefault();open(index-1);}});
 window.addEventListener('resize',()=>{if(dialog.open&&fitMode)fit();});
 return open;
}
