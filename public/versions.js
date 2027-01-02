// Compare system versions numerically; revision numbers only order one spec.
export function compareVersion(a,b){const x=a.replace(/^V/,'').split('.').map(Number),y=b.replace(/^V/,'').split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;}
export const seq=d=>Number(d.seq??d.spec_key.match(/-(\d{3})$/)?.[1]??0);
export function currentDocs(rows){const byKey=new Map();for(const d of rows)if(!byKey.has(d.spec_key)||byKey.get(d.spec_key).rev<d.rev)byKey.set(d.spec_key,d);return [...byKey.values()].sort((a,b)=>compareVersion(b.version,a.version)||seq(a)-seq(b));}
export function latestFor(rows,doc){const current=currentDocs(rows),top=current[0];return top&&top.version===doc.version?current.find(d=>d.spec_key===doc.spec_key)||top:top||doc;}
export const revisionsFor=(rows,key)=>rows.filter(d=>d.spec_key===key).sort((a,b)=>b.rev-a.rev);
