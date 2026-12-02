import {useState} from 'react';
import type {Go} from '../../navigation';
import {useLoad} from '../../club/screens/common';
import {PageHead,PublicShell} from '../shell/Shell';
import {searchStudioProfiles} from './studioProfiles';

export function PlayerDirectory({go}:{go:Go}){
 const[draft,setDraft]=useState(''),[query,setQuery]=useState('');
 const state=useLoad(()=>searchStudioProfiles(query),[query]);
 const profiles=state.data??[];
 return <PublicShell go={go} active="studio"><PageHead cap="Player Studio" title="Find your player profile"/>
  <main className="wrap" style={{display:'grid',gap:24,paddingBottom:48}}>
   <p className="mut">One player identity across RallyQ clubs. Your DUPR ID connects your public tournament record; claiming it requires verification.</p>
   <form className="row" style={{gap:10,flexWrap:'wrap'}} onSubmit={e=>{e.preventDefault();setQuery(draft.trim());}}>
    <label style={{flex:'1 1 260px'}}>Name or DUPR ID<input className="inp" type="search" aria-label="Find a player by name or DUPR ID" value={draft} maxLength={80} onChange={e=>setDraft(e.target.value)} style={{width:'100%'}}/></label>
    <button type="submit" className="btn">Find player</button>
   </form>
   {state.loading&&!state.data&&<p role="status">Loading player profiles…</p>}
   {state.error&&<p role="alert">{state.error}</p>}
   {state.data&&!profiles.length&&<p>No public profile found. Check the spelling or try your DUPR ID.</p>}
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(100%,260px),1fr))',gap:16}} aria-label="Player profiles">
    {profiles.map(p=><article className="card" key={p.profileId} style={{padding:20,display:'grid',gap:12}}>
     <h2 style={{fontSize:24,margin:0,overflowWrap:'anywhere'}}>{p.name}</h2><p className="mut">{p.club}</p>
     <a className="btn ghost" href={'#/public-player/'+p.profileId} onClick={e=>{e.preventDefault();go('public-player',p.profileId);}}>View profile</a>
     {p.mine?<a className="tlink" href="#/club-player-studio" onClick={e=>{e.preventDefault();go('club-player-studio');}}>Open My Studio</a>:!p.claimed&&<a className="tlink" href={'#/club-claim/profile.'+p.profileId} onClick={e=>{e.preventDefault();go('club-claim','profile.'+p.profileId);}}>Claim this profile</a>}
    </article>)}
   </div>
  </main>
 </PublicShell>;
}
