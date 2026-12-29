import {createHash,timingSafeEqual} from 'node:crypto';import {createLocalJWKSet,jwtVerify} from 'jose';import {fail} from './store.mjs';
const digest=s=>createHash('sha256').update(s).digest();
export function config(env=process.env){
 const mode=env.AUTH_MODE,host=env.HOST||'127.0.0.1',port=Number(env.PORT||3300);
 if(!['cf_access','local_dev'].includes(mode))throw new Error('AUTH_MODE_REQUIRED');
 if(!Number.isInteger(port)||port<0||port>65535)throw new Error('INVALID_PORT');
 if(mode==='local_dev'&&(host!=='127.0.0.1'||env.NODE_ENV==='production'))throw new Error('LOCAL_BINDING_FORBIDDEN');
 if(env.SPEC_CLI_NAME&&!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(env.SPEC_CLI_NAME))throw new Error('CLI_NAME_INVALID');
 const c={appName:env.APP_NAME||'Spec Center',cliName:env.SPEC_CLI_NAME||'spec-cli',faviconPath:env.FAVICON_PATH,mode,host,port,origin:env.PUBLIC_ORIGIN||'http://127.0.0.1:'+port,token:env.AI_API_TOKEN||'',ips:(env.AI_API_ALLOWED_IPS||'127.0.0.1,::ffff:127.0.0.1').split(',')};
 if(mode==='cf_access'){if(!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.CF_ACCESS_TEAM_DOMAIN||'')||!env.CF_ACCESS_AUD||!env.ALLOWED_EMAILS||env.ALLOWED_EMAILS.includes(',')||!c.origin.startsWith('https://'))throw new Error('ACCESS_CONFIG_REQUIRED');Object.assign(c,{issuer:'https://'+env.CF_ACCESS_TEAM_DOMAIN,aud:env.CF_ACCESS_AUD,email:env.ALLOWED_EMAILS});}
 return c;
}
export function accessVerifier(c,fetcher=fetch){
 let keyset,until=0,lastTry=0,inflight;
 async function refresh(){if(inflight)return inflight;if(Date.now()-lastTry<30000)fail(401,'KEY_UNAVAILABLE');lastTry=Date.now();inflight=(async()=>{const r=await fetcher(c.issuer+'/cdn-cgi/access/certs',{redirect:'error',signal:AbortSignal.timeout(2000)});if(!r.ok)throw new Error('KEY_FETCH');const raw=await r.text();if(raw.length>128000)throw new Error('KEY_SIZE');keyset=createLocalJWKSet(JSON.parse(raw));until=Date.now()+300000;})();try{await inflight;}finally{inflight=null;}}
 return async token=>{try{if(!keyset||Date.now()>=until)await refresh();
 let result;try{result=await jwtVerify(token,keyset,{algorithms:['RS256'],issuer:c.issuer,audience:c.aud,requiredClaims:['exp','sub','iat','email']});}catch(e){if(e.code!=='ERR_JWKS_NO_MATCHING_KEY')throw e;await refresh();result=await jwtVerify(token,keyset,{algorithms:['RS256'],issuer:c.issuer,audience:c.aud,requiredClaims:['exp','sub','iat','email']});}
 const p=result.payload;if(!result.protectedHeader.kid||typeof p.sub!=='string'||!p.sub||typeof p.iat!=='number'||p.iat>Date.now()/1000||!(p.aud===c.aud||Array.isArray(p.aud)&&p.aud.length===1&&p.aud[0]===c.aud))fail(401,'INVALID_ASSERTION');if(p.email!==c.email)fail(403,'NOT_ALLOWED');return p.sub;
 }catch(e){if(e.status)throw e;fail(401,'INVALID_ASSERTION');}};
}
export function auth(c,verify=accessVerifier(c)){return async(req,ai)=>{
 for(const name of ['authorization','cf-access-jwt-assertion','host','origin'])if(req.rawHeaders.filter((v,i)=>i%2===0&&v.toLowerCase()===name).length>1)fail(400,'DUPLICATE_HEADER');
 if(ai){if(c.mode==='cf_access')fail(403,'REMOTE_AI_DISABLED');if(req.headers['cf-access-jwt-assertion'])fail(403,'IDENTITY_MIX');const m=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'');if(!m||!c.token||!timingSafeEqual(digest(m[1]),digest(c.token)))fail(401,'TOKEN_REQUIRED');if(!c.ips.includes(req.socket.remoteAddress))fail(403,'SOURCE_FORBIDDEN');return 'ai';}
 if(req.headers.authorization)fail(403,'IDENTITY_MIX');
 if(c.mode==='local_dev')return 'local-reviewer';
 const token=req.headers['cf-access-jwt-assertion'];if(!token)fail(401,'ASSERTION_REQUIRED');return verify(token);
};}
