import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPair,exportJWK,SignJWT} from 'jose';import {config,accessVerifier} from '../src/auth.mjs';import {fixture} from './helpers.mjs';
test('JWT signed positives and fail closed claim/signature matrix',async()=>{
 const {publicKey,privateKey}=await generateKeyPair('RS256'),key=await exportJWK(publicKey);key.kid='mock-key';const c={issuer:'https://mock.cloudflareaccess.com',aud:'mock-aud',email:'reviewer@example.invalid'};let calls=0;
 const verify=accessVerifier(c,async()=>{calls++;return new Response(JSON.stringify({keys:[key]}));});
 const sign=async(extra={},kid='mock-key')=>new SignJWT({sub:'mock-sub',email:c.email,aud:c.aud,iss:c.issuer,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+120,...extra}).setProtectedHeader({alg:'RS256',kid}).sign(privateKey);
 assert.equal(await verify(await sign()),'mock-sub');
 for(const bad of [{aud:'bad'},{iss:'https://wrong.invalid'},{email:'other@example.invalid'},{exp:0},{iat:Math.floor(Date.now()/1000)+100},{nbf:Math.floor(Date.now()/1000)+100},{aud:[c.aud,'other']}])await assert.rejects(()=>sign(bad).then(verify));
 const valid=await sign();await assert.rejects(()=>verify(valid.slice(0,-10)+'aaaaaaaaaa'));await assert.rejects(()=>sign({},'unknown').then(verify));assert.equal(calls,1);
 const timeout=accessVerifier(c,async()=>{throw new Error('mock-timeout');});await assert.rejects(()=>timeout(valid));
 assert.throws(()=>config({}));assert.throws(()=>config({AUTH_MODE:'local_dev',HOST:'0.0.0.0'}));assert.throws(()=>config({AUTH_MODE:'local_dev',NODE_ENV:'production'}));
});
test('HTTP identity mixing, cross origin, host and static protection',async t=>{const f=await fixture(t);assert.equal((await f.request('/api/preferences','PATCH',{collapsed:true},{Origin:'https://evil.invalid'})).status,403);assert.equal((await f.request('/assets/unknown.png','GET',undefined,{Authorization:'Bearer synthetic-test-only'})).status,403);assert.equal((await f.request('/api/ai/annotations','GET',undefined,{'Cf-Access-Jwt-Assertion':'mock'})).status,403);f.c.mode='cf_access';assert.equal((await f.request('/')).status,401);assert.equal((await f.request('/assets/unknown.png')).status,401);assert.equal((await f.request('/healthz')).status,200);});
