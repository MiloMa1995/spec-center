import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {fixture} from './helpers.mjs';
test('deployment draft static constraints and local health/RSS',async t=>{for(const name of ['Dockerfile','docker-compose.yml','.env.example','backup.sh','DEPLOYMENT-RUNBOOK.md'])assert.ok(fs.existsSync('deploy/'+name));const docker=fs.readFileSync('deploy/Dockerfile','utf8'),compose=fs.readFileSync('deploy/docker-compose.yml','utf8');assert.match(docker,/USER node/);assert.match(docker,/node:22\.[0-9]+\.[0-9]+-/);assert.match(compose,/127\.0\.0\.1:3300:3300/);assert.match(compose,/mem_limit: 128m/);assert.match(compose,/\/srv\/spec-center\/data:\/app\/data/);const f=await fixture(t),r=await f.request('/healthz');assert.deepEqual(Object.keys(r.data).sort(),['db','ok','status']);assert.equal(r.status,200);console.log(JSON.stringify({node:process.version,sqlite:f.store.get('SELECT sqlite_version() v').v,testProcessRSS:process.memoryUsage().rss,remoteOperations:0}));});

test('exact Compose health command sends PUBLIC_ORIGIN Host to loopback and fails closed',async t=>{
 const {createApp}=await import('../src/server.mjs'),{config}=await import('../src/auth.mjs');
 const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
 const run=promisify(execFile),compose=fs.readFileSync('deploy/docker-compose.yml','utf8');
 // The CMD array is JSON-compatible YAML: execute its actual bytes, without a shell or rewrite.
 const command=JSON.parse(compose.match(/^\s+test: (\[.*\])$/m)[1]);
 assert.deepEqual(command.slice(0,3),['CMD','node','-e']);
 const f=await fixture(t),c=config({AUTH_MODE:'cf_access',HOST:'127.0.0.1',PORT:'3300',PUBLIC_ORIGIN:'https://example.com',CF_ACCESS_TEAM_DOMAIN:'your-team.cloudflareaccess.com',CF_ACCESS_AUD:'mock-audience',ALLOWED_EMAILS:'owner@example.com'});
 const server=createApp(c,f.store);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3300,'127.0.0.1',resolve);});
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 const denied=await fetch('http://127.0.0.1:3300/healthz');assert.equal(denied.status,403);assert.equal((await denied.json()).error.code,'HOST_FORBIDDEN');
 const execute=origin=>run(process.execPath,command.slice(2),{env:{...process.env,PUBLIC_ORIGIN:origin},timeout:5000});
 const good=await execute('https://example.com');assert.equal(good.stdout,'');assert.equal(good.stderr,'');
 await assert.rejects(execute('https://wrong.example.invalid'),e=>e.code===1);
 // Local development fallback uses the same exact command and the configured local origin.
 c.origin='http://127.0.0.1:3300';await execute('');
 await new Promise(resolve=>{server.closeAllConnections();server.close(resolve);});
 await assert.rejects(execute('https://example.com'),e=>e.code===1);
});