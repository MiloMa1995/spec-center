import fs from 'node:fs';
export const fallback=Buffer.from('0000010001000101000001002000300000001600000028000000010000000200000001002000000000000400000000000000000000000000000000000000d35b00ff00000000','hex');
export function favicon(file){
 try{
  if(!file)return fallback;
  const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.size<22||s.size>1048576)return fallback;
  const b=fs.readFileSync(file);if(b.readUInt16LE(0)!==0||b.readUInt16LE(2)!==1)return fallback;
  const n=b.readUInt16LE(4);if(n<1||n>256||6+16*n>b.length)return fallback;
  for(let i=0;i<n;i++){const at=6+16*i,size=b.readUInt32LE(at+8),offset=b.readUInt32LE(at+12);if(!size||offset<6+16*n||offset+size>b.length)return fallback;}
  return b;
 }catch{return fallback;}
}