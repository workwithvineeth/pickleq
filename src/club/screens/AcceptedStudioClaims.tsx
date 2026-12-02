import {useState} from 'react';
import type {ClubBackend} from '../backend';
import type {Registration} from '../types';
import type {ServerBackend} from '../server';
import {appLink,errorText} from './common';

/** Staff prepares a separate private token for each accepted person; an entry owner never claims their partner. */
export function AcceptedStudioClaims({b,registration}:{b:ClubBackend;registration:Registration}){
 const[links,setLinks]=useState<Record<string,string>>({}),[busy,setBusy]=useState<string>(),[error,setError]=useState('');
 const claimBackend=b as ClubBackend&Partial<Pick<ServerBackend,'claimLink'>>;
 if(!claimBackend.claimLink||registration.status!=='accepted'||!registration.studioPlayerIds?.length)return null;
 async function prepare(id:string){setBusy(id);setError('');try{const result=await claimBackend.claimLink!(id);setLinks(old=>({...old,[id]:result.claimed?'Already claimed':appLink('#/club-claim/'+result.token)}));}catch(e){setError(errorText(e));}finally{setBusy(undefined);}}
 return <section aria-label="Accepted player Studio links" style={{display:'grid',gap:12,width:'100%'}}><h3>Player Studios</h3><p className="mut">Each accepted player has an identity before the draw. Share their private link only with that person. They must sign in to claim it.</p>
  {registration.players.map((person,i)=>{const id=registration.studioPlayerIds?.[i];return id&&<div key={id} style={{display:'grid',gap:8}}><button type="button" className="btn ghost sm" disabled={!!busy} onClick={()=>void prepare(id)}>{busy===id?'Preparing…':`Private claim link for ${person.name}`}</button>{links[id]&&(links[id]==='Already claimed'?<p role="status">{person.name} already has a linked Studio.</p>:<label>Private claim link for {person.name}<input className="inp" readOnly value={links[id]} onFocus={e=>e.target.select()}/></label>)}</div>;})}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
