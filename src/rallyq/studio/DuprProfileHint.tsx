import {useEffect,useState} from 'react';
import {lookupDuprProfile,normalizeDuprId,validDuprId,type DuprProfile} from './studioProfiles';

/** Informational lookup. The claim screen separately verifies the existing entry; the ID proves nothing by itself. */
export function DuprProfileHint({duprId,allowClaim=true}:{duprId:string;allowClaim?:boolean}){
 const [result,setResult]=useState<{id:string;profile:DuprProfile|null}|null>(null);
 const id=normalizeDuprId(duprId);
 useEffect(()=>{let active=true;if(!validDuprId(id))return;const timer=setTimeout(()=>{void lookupDuprProfile(id).then(profile=>{if(active)setResult({id,profile});},()=>undefined);},350);return()=>{active=false;clearTimeout(timer);};},[id]);
 const p=result?.id===id?result.profile:null;if(!p)return null;
 return <aside className="studio-dupr-match" aria-label="Existing DUPR profile" style={{padding:'12px 14px',border:'1px solid currentColor',borderRadius:14,fontSize:14,display:'grid',gap:8}}>
  <strong>{p.name}: this DUPR ID already has a Player Studio.</strong>
  <span>Your entry will use this player identity. A second Studio will not be created.</span>
  {p.mine?<a href="#/club-player-studio">Open My Studio</a>:allowClaim&&<>
   <a href={'#/club-claim/profile.'+encodeURIComponent(p.profileId)}>{p.claimed?'Access this profile':'Claim this profile'}</a>
   <small>Use the email on the existing entry or its organiser’s private claim link to verify ownership.</small>
  </>}
  {p.public&&<a href={'#/public-player/'+encodeURIComponent(p.profileId)}>View public profile</a>}
 </aside>;
}
