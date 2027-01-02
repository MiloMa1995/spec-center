// Shared by the local checker and browser. No assets are decoded or copied.
export function revisionDiff(before, after, annotations=[]) {
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 const block=value=>({...value,images:value.images??[],previews:value.previews??[]});
 const old=new Map(before.blocks.map(b=>[b.id,b])),current=new Map(after.blocks.map(b=>[b.id,b]));
 return [...new Set([...old.keys(),...current.keys()])].map(id=>{
  const a=old.get(id),b=current.get(id);
  const regions=c=>c.sections.filter(s=>s.cards.some(card=>card.block===id)).map(s=>({id:s.id,title:s.title,tabs:s.tabs||[],cards:s.cards.filter(card=>card.block===id).map(card=>({...card,focus:card.focus??null}))}));
  const previous=a?{block:block(a),regions:regions(before)}:null,next=b?{block:block(b),regions:regions(after)}:null;
  const changed=JSON.stringify(canonical(previous))!==JSON.stringify(canonical(next));
  const notes=annotations.filter(n=>n.anchor_json?.block===id);
  return {id,before:previous,after:next,kind:!a?'added':!b?'removed':changed?'changed':'unchanged',annotations:notes,
   state:notes.some(n=>n.status==='open')?'未解决':notes.length?'已处理':'待核'};
 }).filter(row=>row.kind!=='unchanged'||row.annotations.length);
}

export function checkRevision(before,after,annotations,handling=[]) {
 const rows=revisionDiff(before,after,annotations),findings=[];
 const add=(id,code,level='review')=>findings.push({id,code,level});
 for(const note of annotations.filter(n=>n.status==='open')) {
  const row=rows.find(r=>r.id===note.anchor_json?.block),entry=handling.find(h=>h.id===note.id);
  if(!row){add(note.id,'MISSING_ANCHOR');continue;}
  if(!entry){add(note.id,'MISSING_HANDLING');continue;}
  if(!entry.reason?.trim()){add(note.id,'MISSING_REASON','block');continue;}
  if(entry.action==='defer'||entry.action==='decline') {add(note.id,'HUMAN_REVIEW');continue;}
  if(entry.action!=='implemented'){add(note.id,'UNKNOWN_ACTION','block');continue;}
  if(!row.after){add(note.id,'REMOVED_BLOCK_REVIEW');continue;}
  if(row.kind==='unchanged')add(note.id,'UNCHANGED_IMPLEMENTATION','block');
  // Only explicit structured claims can block; prose is never guessed.
  if(entry.replace_image===true){
   const hash=note.anchor_json?.hash;
   const targets=row.before?.regions.flatMap(s=>s.tabs.filter(t=>t.hash===hash).map(t=>({section:s.id,key:t.key})))||[];
   if(!hash)add(note.id,'IMAGE_TARGET_UNKNOWN');
   else if(targets.length===1){
    const target=targets[0],region=row.after.regions.find(s=>s.id===target.section),tabs=region?.tabs.filter(t=>t.key===target.key)||[];
    if(tabs.length!==1||!tabs[0].hash)add(note.id,'IMAGE_TARGET_REMOVED_OR_AMBIGUOUS');
    else if(tabs[0].hash===hash)add(note.id,'IMAGE_NOT_REPLACED','block');
   }else if(targets.length>1)add(note.id,'IMAGE_TARGET_AMBIGUOUS');
   else if(row.before?.block.images?.filter(h=>h===hash).length===1){
    if(row.after.block.images?.includes(hash))add(note.id,'IMAGE_NOT_REPLACED','block');
    else add(note.id,'IMAGE_TARGET_REPLACEMENT_REVIEW');
   }else add(note.id,'IMAGE_TARGET_UNKNOWN');
  }
  if(entry.rule_changed===true&&!entry.acceptance?.trim())add(note.id,'ACCEPTANCE_IMPACT_REQUIRED','block');
  if(!entry.evidence?.length)add(note.id,'MISSING_EVIDENCE');
 }
 return {ok:!findings.some(f=>f.level==='block'),requires_review:findings.some(f=>f.level==='review'),findings,rows};
}
