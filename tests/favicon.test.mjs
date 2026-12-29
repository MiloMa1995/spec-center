import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {favicon,fallback} from '../src/favicon.mjs';
test('favicon default, valid ICO, malformed and missing files',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'favicon-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 assert.deepEqual(favicon(),fallback);assert.deepEqual(favicon(path.join(dir,'missing')),fallback);
 const good=path.join(dir,'test.ico');fs.writeFileSync(good,fallback);assert.deepEqual(favicon(good),fallback);
 const bad=Buffer.from(fallback);bad.writeUInt32LE(0xffffffff,18);fs.writeFileSync(good,bad);assert.deepEqual(favicon(good),fallback);
});
test('mounted icon differs from default; directory and oversized files fall back',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'favicon-mount-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const icon=Buffer.from(fallback);icon[icon.length-5]^=255;const file=path.join(dir,'mounted.ico');fs.writeFileSync(file,icon);
 assert.notDeepEqual(icon,fallback);assert.deepEqual(favicon(file),icon);
 assert.deepEqual(favicon(dir),fallback);fs.writeFileSync(file,Buffer.alloc(1048577));assert.deepEqual(favicon(file),fallback);
});
