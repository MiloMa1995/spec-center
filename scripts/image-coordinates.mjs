export function dimensions(data){
 const b=Buffer.from(data.split(',')[1]||'','base64');
 if(b.length>=24&&b.toString('ascii',1,4)==='PNG')return [b.readUInt32BE(16),b.readUInt32BE(20)];
 if(b.length>=10&&b.toString('ascii',0,3)==='GIF')return [b.readUInt16LE(6),b.readUInt16LE(8)];
 if(b[0]===255&&b[1]===216){let i=2;while(i+8<b.length){if(b[i++]!==255)continue;const marker=b[i++],len=b.readUInt16BE(i);if(len<2||i+len>b.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return [b.readUInt16BE(i+5),b.readUInt16BE(i+3)];i+=len;}}
 if(b.length>=30&&b.toString('ascii',12,16)==='VP8X')return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
 if(b.length>=30&&b.toString('ascii',12,16)==='VP8 '&&b.subarray(23,26).equals(Buffer.from([0x9d,0x01,0x2a])))return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
 if(b.length>=25&&b.toString('ascii',12,16)==='VP8L'&&b[20]===0x2f){const bits=b.readUInt32LE(21);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
 return null;
}
export function coordinateText(data){return (data.annotations||[]).filter(a=>a.kind==='image').map(a=>{
 const p=a.anchor_json,d=dimensions(data.draft.content.assets.find(v=>v.hash===p.hash)?.data||''),keys=['x','y',...(p.w===undefined?[]:['w','h'])];
 return '#'+a.num+' '+p.hash+' '+keys.map(k=>k+':'+(p[k]*100).toFixed(2)+'%').join(', ')+' · '+(d?keys.map(k=>k+':'+Math.round(p[k]*d[['x','w'].includes(k)?0:1])+'px').join(', '):'原图像素尺寸未知（未裁图）');
}).join('\n');}
