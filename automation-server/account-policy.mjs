export function scopeRules(existing,incoming,accountKey,configured){
 if(typeof accountKey!=='string'||!/^instagram:\d{2,40}$/.test(accountKey)||!configured.includes(accountKey))throw Error('Choose a configured Instagram account');
 if(!Array.isArray(incoming)||incoming.some(r=>r.accountKey!==accountKey))throw Error('Rules must belong to selected account');
 const others=existing.filter(r=>r.accountKey!==accountKey);
 if(new Set([...others,...incoming].map(r=>r.id)).size!==others.length+incoming.length)throw Error('Duplicate rule ID');
 if(others.length+incoming.length>200)throw Error('Too many rules');
 return [...others,...incoming];
}
export function ruleFingerprint(r){
 return JSON.stringify([r.id,r.accountKey,r.mediaId,r.matchMode,r.keywords,r.publicEnabled,r.publicText,r.dmEnabled,r.dmText,r.enabled]);
}
export function eligibleRule(event,rule){
 return !!rule&&rule.enabled&&event.ruleFingerprint===ruleFingerprint(rule);
}
