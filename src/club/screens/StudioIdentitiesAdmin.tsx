import {useState} from 'react';
import {rallyStudioClient} from '../../rallyq/private/backend';
import {normalizeClaimDupr,normalizeClaimName} from '../../rallyq/studio/claimIdentity';
import {appLink,errorText,useLoad} from './common';

interface Identity{profile_id:string;name:string;dupr_id?:string;anchor_roster_id?:string;public:boolean;claimed:boolean;owner_count:number;email?:string;has_email:boolean;clubs:{id:string;name:string}[];roster_ids:string[]}
const api=rallyStudioClient;
export function StudioIdentitiesAdmin(){
 const[draft,setDraft]=useState(''),[query,setQuery]=useState(''),[selected,setSelected]=useState<string>();
 const[name,setName]=useState(''),[dupr,setDupr]=useState(''),[email,setEmail]=useState(''),[changeEmail,setChangeEmail]=useState(false),[reason,setReason]=useState('');
 const[busy,setBusy]=useState(false),[note,setNote]=useState(''),[error,setError]=useState(''),[privateLink,setPrivateLink]=useState('');
 const state=useLoad(async()=>{const{data,error}=await api().rpc('studio_admin_profiles',{p_query:query,p_limit:60});if(error)throw new Error(error.message);return(Array.isArray(data)?data:[]) as Identity[]},[query]);
 const profile=state.data?.find(p=>p.profile_id===selected);
 const choose=(p:Identity)=>{setSelected(p.profile_id);setName(p.name);setDupr(p.dupr_id??'');setEmail(p.email??'');setChangeEmail(false);setReason('');setNote('');setError('');setPrivateLink('');};
 const run=async(action:'correct'|'undo'|'link')=>{
  if(!profile||busy)return;const why=reason.trim();setError('');setNote('');
  if(why.length<8){setError('Add a reason of at least 8 characters for the audit log.');return;}
  if(action==='correct'&&(!normalizeClaimName(name)||!normalizeClaimDupr(dupr))){setError('A player name and DUPR ID are required.');return;}
  if(action==='undo'&&!window.confirm(`Undo the Studio claim for ${profile.name}? This removes linked profile ownership and expires old claim links. Their private diary is kept. The player will need to verify again.`))return;
  setBusy(true);setPrivateLink('');
  try{
   const rpc=action==='correct'?'studio_admin_correct_identity':action==='undo'?'studio_admin_unclaim':'studio_admin_claim_link';
   const args=action==='correct'?{p_profile:profile.profile_id,p_name:normalizeClaimName(name),p_dupr:normalizeClaimDupr(dupr),p_email:changeEmail?email.trim():null,p_reason:why}:{p_profile:profile.profile_id,p_reason:why};
   const{data,error}=await api().rpc(rpc,args);if(error)throw new Error(error.message);if(data?.error)throw new Error(String(data.error));
   if(action==='link'){
    if(data?.claimed)setNote('This profile is already claimed. Review the ownership issue before generating another link.');
    else if(data?.token){setPrivateLink(appLink('#/club-claim/'+encodeURIComponent(String(data.token))));setNote('Private claim link prepared. It expires in seven days and can be used once. Share it only with the verified player.');}
   }else{setNote(action==='correct'?'Identity corrected and audited. Existing profile ownership was retained.':'Claim undone and audited. Old claim links have expired.');state.reload();}
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 return <section className="card section" aria-label="Player identity corrections">
  <div><h2>Player identities across clubs</h2><p className="small muted">Correct the existing identity, review a claim conflict or issue a private verification link. Every change requires a reason and is audited. Private player diaries are never shown.</p></div>
  <form className="row" style={{gap:12,flexWrap:'wrap',alignItems:'end'}} onSubmit={e=>{e.preventDefault();setSelected(undefined);setQuery(draft.trim());}}>
   <label style={{flex:'1 1 260px'}}>Player name or DUPR ID<input className="input" aria-label="Find player identity" value={draft} maxLength={100} onChange={e=>setDraft(e.target.value)}/></label><button className="btn" type="submit">Find player</button>
  </form>
  {state.loading&&!state.data&&<p role="status">Loading player identities…</p>}{state.error&&<p role="alert">{state.error}</p>}
  <div className="list">{state.data?.map(p=><div key={p.profile_id} style={{display:'flex',justifyContent:'space-between',gap:14,flexWrap:'wrap'}}><div><b>{p.name}</b><p className="small muted" style={{margin:0}}>{p.dupr_id?'DUPR '+p.dupr_id:'DUPR ID missing'} · {p.clubs.map(c=>c.name).join(' / ')}</p><span className="small muted">{p.claimed?'Claimed':'Unclaimed'}{!p.has_email?' · Entry email missing':''}</span></div><button type="button" className="btn btn-outline" onClick={()=>choose(p)}>Review identity</button></div>)}</div>
  {state.data&&!state.data.length&&<p>No matching player identity found.</p>}
  {profile&&<section className="section" aria-label={'Correct '+profile.name} style={{display:'grid',gap:14}}>
   <h3>{profile.name}</h3><p className="small muted">One canonical identity · {profile.roster_ids.length} linked club records · {profile.owner_count} linked account{profile.owner_count===1?'':'s'}</p>
   <label>Recorded player name<input className="input" aria-label="Correct player name" value={name} maxLength={60} onChange={e=>setName(e.target.value)}/></label>
   <label>DUPR ID<input className="input" aria-label="Correct DUPR ID" value={dupr} maxLength={20} onChange={e=>setDupr(normalizeClaimDupr(e.target.value))}/></label>
   <label className="pq-check"><input type="checkbox" checked={changeEmail} disabled={!profile.anchor_roster_id} onChange={e=>setChangeEmail(e.target.checked)}/> Correct the original entry email</label>
   {changeEmail&&<label>Original entry email<input className="input" aria-label="Correct original entry email" type="email" value={email} maxLength={254} onChange={e=>setEmail(e.target.value)}/><span className="small muted">Leave blank only to remove a wrong entry email. No account email is changed.</span></label>}
   {!profile.anchor_roster_id&&<p className="small muted">This identity has no original verification record. Email corrections require manual provenance review; an anchor will not be reassigned automatically.</p>}
   <label>Reason for the audit log<textarea className="input" aria-label="Identity correction reason" value={reason} rows={3} maxLength={300} onChange={e=>setReason(e.target.value)}/></label>
   <div className="row" style={{gap:10,flexWrap:'wrap'}}><button type="button" className="btn" disabled={busy} onClick={()=>void run('correct')}>Save correction</button><button type="button" className="btn btn-outline" disabled={busy||!profile.claimed} onClick={()=>void run('undo')}>Undo incorrect claim</button><button type="button" className="btn btn-outline" disabled={busy||profile.claimed} onClick={()=>void run('link')}>Prepare private claim link</button></div>
   {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
   {privateLink&&<div style={{display:'grid',gap:10}}><label>Private verification link<input className="input" readOnly value={privateLink} aria-label="Private claim link"/></label><button type="button" className="btn btn-outline" onClick={async()=>{try{await navigator.clipboard.writeText(privateLink);setNote('Private link copied. Send it only to the verified player.');}catch{setNote('Copy the private link from the field above.');}}}>Copy private claim link</button></div>}
  </section>}
 </section>;
}
