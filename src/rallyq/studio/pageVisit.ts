import {rallyStudioClient} from '../private/backend';

/** Anonymous open count for a public page: a random per-browser id, no name, no IP. Never throws. */
export function visitorId(store:Pick<Storage,'getItem'|'setItem'>=localStorage):string{
 let v=store.getItem('rq-vid');
 if(!v){v=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2);store.setItem('rq-vid',v);}
 return v;
}
export function logPageVisit(page:string){
 try{void Promise.resolve(rallyStudioClient().rpc('log_page_visit',{p_page:page,p_visitor:visitorId()})).catch(()=>{});}catch{/* counting must never break the page */}
}
