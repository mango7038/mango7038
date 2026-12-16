import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {selectRule,failureDisposition,sameComment,recoverEvents} from './policy.mjs';
import {generateCaption} from './ai-caption.mjs';
import {scopeRules,ruleFingerprint,eligibleRule} from './account-policy.mjs';

const PORT=Number(process.env.PORT||8787), API_KEY=process.env.POSTFLOW_AUTOMATION_API_KEY||'';
const APP_SECRET=process.env.META_APP_SECRET||'',VERIFY_TOKEN=process.env.META_WEBHOOK_VERIFY_TOKEN||'';
const GRAPH_VERSION=process.env.META_GRAPH_VERSION||'v23.0';
const DATA_FILE=process.env.POSTFLOW_AUTOMATION_DATA_FILE||'./automation-data.json';
const TOKENS=(()=>{try{return JSON.parse(process.env.META_INSTAGRAM_ACCOUNTS_JSON||'{}')}catch{return {}}})();
if(!API_KEY||!APP_SECRET||!VERIFY_TOKEN)throw Error('Set POSTFLOW_AUTOMATION_API_KEY, META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN');
let db={rules:[],events:[],deliveries:[],paused:false,aiUsage:{}},pending=Promise.resolve();
try{db={...db,...JSON.parse(await fs.readFile(DATA_FILE,'utf8'))}}catch(e){if(e.code!=='ENOENT')throw e}
recoverEvents(db.events);
const json=(res,code,obj)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store','access-control-allow-origin':'*','access-control-allow-headers':'authorization, content-type','access-control-allow-methods':'GET, PUT, POST, OPTIONS'});res.end(JSON.stringify(obj))};
const persist=()=>{pending=pending.catch(()=>{}).then(async()=>{const temp=DATA_FILE+'.tmp';await fs.writeFile(temp,JSON.stringify(db),{mode:0o600});await fs.rename(temp,DATA_FILE)});return pending};
const validKey=req=>{const value=req.headers.authorization||'';const a=Buffer.from(value),b=Buffer.from('Bearer '+API_KEY);return a.length===b.length&&crypto.timingSafeEqual(a,b)};
const getBody=async req=>{let chunks=[],length=0;for await(const c of req){length+=c.length;if(length>1048576)throw Error('Payload too large');chunks.push(c)}return Buffer.concat(chunks)};
const normalizeRule=r=>({id:String(r.id||crypto.randomUUID()),name:String(r.name||'').slice(0,80),accountKey:String(r.accountKey||''),mediaId:String(r.mediaId||''),matchMode:r.matchMode==='any'?'any':'keywords',keywords:Array.isArray(r.keywords)?r.keywords.map(k=>String(k).trim().toUpperCase()).filter(Boolean).slice(0,20):[],publicEnabled:!!r.publicEnabled,publicText:String(r.publicText||'').slice(0,1000),dmEnabled:!!r.dmEnabled,dmText:String(r.dmText||'').slice(0,1000),enabled:!!r.enabled,updatedAt:new Date().toISOString()});
const ruleValid=r=>r.name&&r.accountKey.startsWith('instagram:')&&(r.matchMode==='any'||r.keywords.length)&&(!r.publicEnabled||r.publicText)&&(!r.dmEnabled||r.dmText)&&(r.publicEnabled||r.dmEnabled)&&(!r.mediaId||/^\d{5,100}$/.test(r.mediaId));
const findAccount=id=>Object.entries(TOKENS).find(([key,v])=>key==='instagram:'+id&&String(v.igUserId)===String(id));
const configuredKeys=()=>Object.keys(TOKENS).filter(k=>findAccount(k.slice('instagram:'.length))?.[0]===k);
const graph=async(path,body,token)=>{const response=await fetch('https://graph.instagram.com/'+GRAPH_VERSION+'/'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});const data=await response.json().catch(()=>({}));if(!response.ok||data.error)throw Object.assign(Error('Meta API '+response.status),{httpStatus:response.ok?400:response.status});return data};
const extract=payload=>{const result=[];for(const entry of payload.entry||[]){for(const c of entry.changes||[]){if(c.field!=='comments')continue;const v=c.value||{};if(v.id&&v.text&&v.media?.id&&String(v.from?.id||'')!==String(entry.id||''))result.push({id:String(v.id),text:String(v.text),mediaId:String(v.media.id),accountId:String(entry.id||''),at:Number(entry.time)>0?Math.min(Date.now(),Number(entry.time)*1000):Date.now()})}}return result};
const matches=(r,c)=>r.enabled&&r.accountKey==='instagram:'+c.accountId&&(!r.mediaId||r.mediaId===c.mediaId)&&(r.matchMode==='any'||r.keywords.some(k=>c.text.toUpperCase().includes(k)));
let working=false;
async function processQueue(){
 if(working||db.paused)return;working=true;
 try{for(const ev of db.events.filter(e=>e.status==='pending'||(e.status==='retry'&&e.nextAt<=Date.now()))){
  if(db.paused)break;
  const r=db.rules.find(x=>x.id===ev.ruleId),account=findAccount(ev.accountId);
  if(db.events.some(x=>x!==ev&&sameComment(x,ev)&&(x.dmSent||x.publicSent||['processing','attention','sent'].includes(x.status)))){ev.status='skipped';ev.error='Another delivery exists for this comment';await persist();continue;}
  if(!r||!matches(r,ev)||!account||!eligibleRule(ev,r)){ev.status='skipped';ev.error='Account or rule unavailable/changed; no new reply sent';await persist();continue}
  const token=account[1].accessToken,igUserId=account[1].igUserId;
  if(!token||!igUserId){ev.status='blocked';ev.error='Missing server-side Instagram account credentials';await persist();continue}
  ev.status='processing';await persist();
  let dmOk=!r.dmEnabled,publicOk=!r.publicEnabled;
  try{
   if(db.paused){ev.status='pending';await persist();break;}
   if(r.dmEnabled&&!ev.dmSent){
    if(Date.now()-ev.at>7*86400000)throw Object.assign(Error('Private reply eligibility window expired'),{httpStatus:400});
    const d=await graph(igUserId+'/messages',{recipient:{comment_id:ev.id},message:{text:r.dmText}},token);
    if(!d.message_id&&!d.id)throw Error('Private reply response missing message ID; verify manually');
    ev.dmSent=true;ev.dmResponseId=d.message_id||d.id;dmOk=true;await persist();
   }else if(ev.dmSent)dmOk=true;
   if(db.paused){ev.status='pending';await persist();break;}
   if(!eligibleRule(ev,db.rules.find(x=>x.id===ev.ruleId))){ev.status='skipped';ev.error='Rule changed after processing began';await persist();continue;}
   if(r.publicEnabled&&!ev.publicSent){
    const message=r.publicText;
    const d=await graph(ev.id+'/replies',{message},token);
    if(!d.id)throw Error('Public reply response missing ID; verify manually');
    ev.publicSent=true;ev.publicResponseId=d.id;publicOk=true;await persist();
   }else if(ev.publicSent)publicOk=true;
   ev.status=dmOk&&publicOk?'sent':'partial';ev.error='';
  }catch(error){ev.attempts=(ev.attempts||0)+1;ev.error=String(error.message).slice(0,350);const disposition=failureDisposition(error.httpStatus,ev.attempts);ev.status=disposition.status;ev.nextAt=disposition.delay?Date.now()+disposition.delay:0}
  db.deliveries.push({accountKey:'instagram:'+ev.accountId,commentId:ev.id,ruleId:ev.ruleId,status:ev.status,dmSent:!!ev.dmSent,publicSent:!!ev.publicSent,error:ev.error||'',at:new Date().toISOString()});db.deliveries=db.deliveries.slice(-2000);await persist();
 }}finally{working=false}
}
const server=http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://localhost');
 if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-headers':'authorization, content-type','access-control-allow-methods':'GET, PUT, POST, OPTIONS'});return res.end()}
 if(url.pathname==='/health'&&req.method==='GET')return json(res,200,{ok:true,configuredAccounts:Object.keys(TOKENS).length});
 if(url.pathname==='/webhook'&&req.method==='GET')return url.searchParams.get('hub.mode')==='subscribe'&&url.searchParams.get('hub.verify_token')===VERIFY_TOKEN?(res.writeHead(200,{'content-type':'text/plain'}),res.end(url.searchParams.get('hub.challenge')||'')):json(res,403,{error:'Verification failed'});
 if(url.pathname==='/webhook'&&req.method==='POST'){
  const body=await getBody(req),sig=req.headers['x-hub-signature-256']||'';
  const expected='sha256='+crypto.createHmac('sha256',APP_SECRET).update(body).digest('hex');
  if(Buffer.byteLength(sig)!==Buffer.byteLength(expected)||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return json(res,403,{error:'Invalid signature'});
  const events=extract(JSON.parse(body.toString()));for(const c of events){if(db.paused||db.events.some(e=>sameComment(e,c)))continue;const r=selectRule(db.rules,c,matches);if(r&&findAccount(c.accountId))db.events.push({...c,ruleId:r.id,ruleFingerprint:ruleFingerprint(r),status:'pending',attempts:0})}
  await persist();res.writeHead(200);res.end('EVENT_RECEIVED');runQueue();return;
 }
 if(!validKey(req))return json(res,401,{error:'Unauthorized'});
 if(url.pathname==='/api/rules'&&req.method==='GET'){const key=url.searchParams.get('accountKey');if(!configuredKeys().includes(key))return json(res,400,{error:'Select a configured Instagram account'});return json(res,200,{rules:db.rules.filter(r=>r.accountKey===key)});}
 if(url.pathname==='/api/rules'&&req.method==='PUT'){
  const input=JSON.parse((await getBody(req)).toString());if(!Array.isArray(input.rules))return json(res,400,{error:'Rules array required'});const rules=input.rules;
  if(rules.length>200)return json(res,400,{error:'Too many rules'});
  const normalized=rules.map(normalizeRule);
  if(new Set(normalized.map(r=>r.id)).size!==normalized.length||normalized.some(r=>!ruleValid(r)))return json(res,400,{error:'Invalid rule configuration'});
  try{db.rules=scopeRules(db.rules,normalized,input.accountKey,configuredKeys());}catch(e){return json(res,400,{error:e.message});}await persist();return json(res,200,{ok:true,count:normalized.length});
 }
 if(url.pathname==='/api/control'&&req.method==='GET')return json(res,200,{paused:!!db.paused});
 if(url.pathname==='/api/control'&&req.method==='PUT'){
  const input=JSON.parse((await getBody(req)).toString());if(typeof input.paused!=='boolean')return json(res,400,{error:'Boolean paused required'});
  db.paused=input.paused;await persist();return json(res,200,{paused:db.paused});
 }
 if(url.pathname==='/api/ai/caption'&&req.method==='POST'){
  const input=JSON.parse((await getBody(req)).toString());
  if(!input||typeof input.topic!=='string'||!input.topic.trim())return json(res,400,{error:'Post topic required'});
  if(!process.env.POSTFLOW_AI_ENDPOINT||!process.env.POSTFLOW_AI_API_KEY||!process.env.POSTFLOW_AI_MODEL)return json(res,503,{error:'AI provider not configured'});
  const day=new Date().toISOString().slice(0,10),limit=Math.max(1,Math.min(200,Number(process.env.POSTFLOW_AI_DAILY_LIMIT)||30));
  const count=Number(db.aiUsage?.[day]||0);if(count>=limit)return json(res,429,{error:'Daily AI request limit reached'});
  db.aiUsage={[day]:count+1};await persist();
  try{return json(res,200,{caption:await generateCaption(input)});}catch(e){return json(res,e.status||502,{error:e.status===400?'Invalid caption request':e.status===503?'AI provider configuration unavailable':'AI request failed'});}
 }
 if(url.pathname==='/api/analytics'&&req.method==='GET'){
  const key=url.searchParams.get('accountKey');if(!configuredKeys().includes(key))return json(res,400,{error:'Select a configured Instagram account'});const d=db.deliveries.filter(x=>x.accountKey===key),events=db.events.filter(x=>'instagram:'+x.accountId===key);return json(res,200,{paused:!!db.paused,attention:events.filter(x=>x.status==='attention').length,total:d.length,sent:d.filter(x=>x.status==='sent').length,failed:d.filter(x=>x.status==='failed').length,recent:d.slice(-50).reverse(),queued:events.filter(x=>['pending','retry','processing'].includes(x.status)).length});
 }
 return json(res,404,{error:'Not found'});
 }catch(e){console.error(e);return json(res,500,{error:'Request failed'})}
});
await persist();
const runQueue=()=>void processQueue().catch(e=>console.error('Queue persistence/processing failed; inspect storage',e.message));
server.listen(PORT,()=>console.log('PostFlow automation server listening on '+PORT));
setInterval(runQueue,30000).unref();
