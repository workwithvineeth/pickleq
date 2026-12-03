const KEY='rq-profile-origin';
export interface ProfileOrigin{playerId:string;href:string;label:string}
const uuid=/^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const safeOrigin=(href:string)=>/^#\/(?:results|event)\/[^\s?#]+$/.test(href)||/^\/(?:[A-Za-z0-9_-]+\/)*receipts\/[A-Za-z0-9-]+\/(?:index\.html)?(?:#[A-Za-z0-9%-]+)?$/.test(href);
/** Discovery context only. This never grants ownership or stores a claim token. */
export function rememberProfileOrigin(playerId:string,href=location.hash,label='Back to tournament'){
 if(!uuid.test(playerId)||!safeOrigin(href))return;
 try{sessionStorage.setItem(KEY,JSON.stringify({playerId,href,label}));}catch{}
}
export function profileOrigin(playerIds:readonly string[]):ProfileOrigin|null{
 try{const value=JSON.parse(sessionStorage.getItem(KEY)||'null') as ProfileOrigin|null;return value&&playerIds.includes(value.playerId)&&safeOrigin(value.href)?value:null;}catch{return null;}
}
