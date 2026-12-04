import {useState} from 'react';
import {useLoad} from '../../club/screens/common';
import {myStudioClaimRequests,requestStudioClaim} from './studioProfiles';
import {normalizeClaimDupr,normalizeClaimName} from './claimIdentity';

/** Whether a "can't claim" message still allows asking RallyQ to verify (not for profiles already claimed or unavailable). */
export const canRequestClaim=(error:string)=>!/already (been )?claimed|already linked|unavailable/i.test(error);

/**
 * For players with no entry email on file and no organiser link: ask RallyQ to verify them.
 * The request links nothing; a RallyQ admin checks it and approves or rejects it.
 */
export function RequestClaim({profileId,recordedName}:{profileId:string;recordedName?:string}){
 const mine=useLoad(()=>myStudioClaimRequests(),[profileId]);
 const[name,setName]=useState(recordedName??''),[dupr,setDupr]=useState(''),[note,setNote]=useState('');
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[sent,setSent]=useState(false);
 const existing=mine.data?.find(r=>r.profileId===profileId&&(r.status==='pending'||r.status==='rejected'));
 if(sent||existing?.status==='pending')return <section className="card section" aria-label="Claim request sent">
  <h2>Request sent</h2>
  <p role="status" style={{margin:0}}>RallyQ will check it’s you and link this profile to your account. It shows up in My Studio once approved, usually within a day.</p>
 </section>;
 async function submit(){
  const person=normalizeClaimName(name),id=normalizeClaimDupr(dupr);
  if(!person){setErr('Enter your full name as it appears on the results.');return;}
  if(id&&!/^[A-Z0-9-]{3,20}$/.test(id)){setErr('Enter a valid DUPR ID: 3 to 20 letters or numbers, or leave it empty if you have none.');return;}
  setBusy(true);setErr('');
  try{await requestStudioClaim(profileId,{name:person,duprId:id,note:note.trim()});setSent(true);}
  catch(e){setErr(e instanceof Error?e.message:'Could not send your request. Try again.');}
  finally{setBusy(false);}
 }
 return <section className="card section" aria-label="Ask RallyQ to verify me">
  <h2>Ask RallyQ to verify you</h2>
  <p style={{margin:0}}>No entry email or claim link? Send a request. We check it’s really you before anything is linked.</p>
  {existing?.status==='rejected'&&<p className="small muted" style={{margin:0}}>Your last request for this profile wasn’t approved. Add more detail in the note so we can check.</p>}
  <form onSubmit={e=>{e.preventDefault();void submit();}} style={{display:'grid',gap:14,maxWidth:540}}>
   <label>Full player name<input className="input" aria-label="Your full name" value={name} maxLength={60} autoComplete="name" onChange={e=>{setName(e.target.value);setErr('');}}/></label>
   <label>DUPR ID (leave empty if you have none)<input className="input" aria-label="Your DUPR ID" value={dupr} maxLength={20} autoCapitalize="characters" autoComplete="off" onChange={e=>{setDupr(normalizeClaimDupr(e.target.value));setErr('');}}/></label>
   <label>How can we confirm it’s you?<textarea className="input" aria-label="How we can confirm it’s you" value={note} rows={3} maxLength={300} placeholder="e.g. your club, your doubles partner, or your Instagram handle" onChange={e=>setNote(e.target.value)}/></label>
   {err&&<p role="alert" style={{margin:0}}>{err}</p>}
   <div className="meta"><button type="submit" className="btn btn-primary" disabled={busy}>{busy?'Sending…':'Send request'}</button></div>
  </form>
 </section>;
}
