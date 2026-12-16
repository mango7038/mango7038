export function selectRule(rules,event,matches){
 return rules.filter(r=>matches(r,event)).sort((a,b)=>Number(!!b.mediaId)-Number(!!a.mediaId)||Number(b.matchMode!=='any')-Number(a.matchMode!=='any'))[0]||null;
}
export function failureDisposition(status,attempts){
 if(status===429&&attempts<4)return {status:'retry',delay:[60000,300000,900000][Math.min(attempts-1,2)]};
 if(!status||status>=500||status===429)return {status:'attention',delay:0};
 return {status:'failed',delay:0};
}
export function sameComment(a,b){return a.id===b.id&&a.accountId===b.accountId}
export function recoverEvents(events){for(const e of events)if(e.status==='processing'){e.status='attention';e.error='Interrupted delivery; verify before retry.';}return events;}
