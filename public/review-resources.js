// Only visible page/state resources have a live image source. Cache policy remains server-owned.
export function mountResources(root){
 const visible=new WeakSet();
 const sync=img=>{const url=img.dataset.resource;if(visible.has(img)&&url){if(img.getAttribute('src')!==url)img.src=url;}else img.removeAttribute('src');};
 const observer=new IntersectionObserver(entries=>{for(const e of entries){if(e.isIntersecting)visible.add(e.target);else visible.delete(e.target);sync(e.target);}});
 root.querySelectorAll('img').forEach(img=>{
  // Preserve the measured intrinsic ratio when releasing the decoded resource.
  // width:100%;height:auto keeps this placeholder responsive across viewports.
  img.addEventListener('load',()=>{
   if(img.naturalWidth&&img.naturalHeight){img.width=img.naturalWidth;img.height=img.naturalHeight;}
  });
  observer.observe(img);
 });
 const dialog=document.getElementById('lightbox');
 dialog?.addEventListener('close',()=>document.getElementById('light-image')?.removeAttribute('src'));
 const changes=new MutationObserver(entries=>{for(const e of entries)if(e.target.tagName==='IMG')sync(e.target);});
 changes.observe(root,{subtree:true,attributes:true,attributeFilter:['data-resource']});
 window.addEventListener('pagehide',()=>{observer.disconnect();changes.disconnect();root.querySelectorAll('img').forEach(img=>img.removeAttribute('src'));},{once:true});
}
