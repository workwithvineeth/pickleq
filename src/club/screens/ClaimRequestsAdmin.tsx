import {useState} from 'react';
import {rallyStudioClient} from '../../rallyq/private/backend';
import {errorText,useLoad} from './common';

export interface ClaimRequest{id:number;profile_id:string;profile_name:string;profile_dupr?:string|null;name:string;dupr_id?:string|null;note?:string|null;email?:string|null;created_at:string;clubs:string[];claimed:boolean;other_requests:number}
const api=rallyStudioClient;

/** RallyQ admins: players who asked to claim a profile. Approve links the profile to their account; nothing links before that. */
export function ClaimRequestsAdmin(){
 const state=useLoad(async()=>{const{data,error}=await api().rpc('studio_admin_claim_requests');if(error)throw new Error(error.message);return(Array.isArray(data)?data:[]) as ClaimRequest[];},[]);
 const[reasons,setReasons]=useState<Record<number,string>>({}),[busy,setBusy]=useState<number>(),[note,setNote]=useState(''),[error,setError]=useState('');
 async function decide(r:ClaimRequest,approve:boolean){
  const why=(reasons[r.id]??'').trim();setError('');setNote('');
  if(why.length<4){setError(`Add how you checked ${r.name} (at least 4 characters) for the audit log.`);return;}
  setBusy(r.id);
  try{const{error:e}=await api().rpc('studio_admin_decide_claim',{p_request:r.id,p_approve:approve,p_reason:why});if(e)throw new Error(e.message);
   setNote(approve?`${r.profile_name} is now linked to ${r.email??'their account'}.`:`Request from ${r.email??r.name} rejected.`);state.reload();}
  catch(e){setError(errorText(e));}finally{setBusy(undefined);}
 }
 const list=state.data??[];
 return <section className="card section" aria-label="Claim requests">
  <div><h2>Claim requests{list.length?` (${list.length})`:''}</h2><p className="small muted">Players without an entry email asked to claim these profiles. Check it’s really them (WhatsApp, Instagram, organiser) before approving. Approving links the profile to the account that asked.</p></div>
  {state.loading&&!state.data&&<p role="status">Loading claim requests…</p>}{state.error&&<p role="alert">{state.error}</p>}
  {state.data&&!list.length&&<p>No claim requests waiting.</p>}
  <div className="list">{list.map(r=><div key={r.id} style={{display:'grid',gap:8}}>
   <div><b>{r.profile_name}</b> <span className="small muted">· {r.clubs.join(' / ')||'No club'} · profile DUPR {r.profile_dupr||'missing'}</span></div>
   <p className="small" style={{margin:0}}>Asked by <b>{r.name}</b> ({r.email||'no email'}) · DUPR {r.dupr_id||'none given'} · {new Date(r.created_at).toLocaleString()}</p>
   {r.note&&<p className="small" style={{margin:0}}>“{r.note}”</p>}
   {r.other_requests>0&&<p className="small" role="note" style={{margin:0}}>⚠ {r.other_requests} other account{r.other_requests===1?' has':'s have'} also asked for this profile.</p>}
   {r.claimed&&<p className="small" role="note" style={{margin:0}}>Already claimed by another account. Undo that claim in Player identities first if it was wrong.</p>}
   <label>How you checked<input className="input" aria-label={'How you checked '+r.name} value={reasons[r.id]??''} maxLength={300} onChange={e=>setReasons(x=>({...x,[r.id]:e.target.value}))}/></label>
   <div className="row" style={{gap:10,flexWrap:'wrap'}}><button type="button" className="btn" disabled={busy===r.id||r.claimed} onClick={()=>void decide(r,true)}>Approve claim</button><button type="button" className="btn btn-outline" disabled={busy===r.id} onClick={()=>void decide(r,false)}>Reject</button></div>
  </div>)}</div>
  {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
 </section>;
}
