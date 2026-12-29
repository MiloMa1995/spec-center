export function identity(project,version,seq,rev){
 if(!/^[A-Z][A-Z0-9_-]{1,30}$/.test(project)||!/^V(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)||!/^\d{3}$/.test(seq)||seq==='000'||!/^R[1-9]\d*$/.test(rev)||!Number.isSafeInteger(Number(rev.slice(1))))throw Object.assign(new Error('INVALID_IDENTITY'),{status:400,code:'INVALID_IDENTITY'});
 const spec_key=project+'-'+version+'-'+seq;return {spec_key,rev:Number(rev.slice(1)),full_code:spec_key+'@'+rev};
}
export function parseCode(code){
 const m=typeof code==='string'&&code.match(/^(.+)-(V\d+\.\d+\.\d+)-(\d{3})@(R\d+)$/);
 if(!m)throw Object.assign(new Error('INVALID_IDENTITY'),{status:400,code:'INVALID_IDENTITY'});
 return identity(...m.slice(1));
}