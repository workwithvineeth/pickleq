import type {CSSProperties} from 'react';
import type {Go} from '../../navigation';
import {useLoad} from '../../club/screens/common';
import {loadPublicPlayer} from '../private/backend';
import {searchStudioProfiles} from '../studio/studioProfiles';
import {receiptsForPlayers} from '../receipts/playerReceipts';
import {studioEdition} from '../studio/studioEditions';
import {StudioHero,StudioMatchList,studioLink} from '../studio/StudioExperience';
import {matchKind} from '../studio/records';
import {eventChapters} from '../studio/studioMoments';
import './homeStudioPreview.css';

/** A real public Studio projection; private stores, journals and goals never load here. */
export function HomeStudioPreview({go}:{go:Go}){
 const state=useLoad(async()=>{const profiles=await searchStudioProfiles('');if(!profiles.length)return null;return loadPublicPlayer(profiles[0].profileId);},[]);
 const p=state.data;
 const receipt=p?receiptsForPlayers([p.playerId,...p.rosterIds??[],...p.official.map(m=>m.me)])[0]:undefined;
 const edition=studioEdition(receipt),kind=edition?.kind??(p?.official.every(m=>matchKind(m)==='singles')?'singles':'doubles');
 const chapter=p?eventChapters(p.official).find(c=>c.kind===kind):undefined;
 return <div className="home-studio-showcase">
  <div className="sech"><div><span className="cap">Player Studio</span><h2 className="disp h2" style={{marginTop:10}}>Your game.<br/>On the record.</h2><p className="hm-intro">Your public tournament story, with a private space for the work between matchdays.</p></div><div className="row" style={{flexWrap:'wrap',gap:10}}><a className="btn" {...studioLink(go,'club-player-studio')}>Open Player Studio</a><a className="btn ghost" {...studioLink(go,'players')}>Find your profile</a></div></div>
  {p?<div className="studio-experience home-studio-preview" aria-label={`${p.name}'s public Player Studio preview`} style={{'--studio-night-image':`url('${import.meta.env.BASE_URL}receipts/central-november-open/assets/original-1.webp')`,'--studio-day-image':`url('${import.meta.env.BASE_URL}rallyq/court-day.jpg')`} as CSSProperties}>
   <div className="home-studio-preview-bar"><span>Public Studio · {p.name}</span><a {...studioLink(go,'public-player',p.profileId??p.playerId)}>Open full profile</a></div>
   <StudioHero publicView headingLevel={2} name={p.name} club={[p.club,p.city].filter(Boolean).join(' · ')} photo={p.photoUrl||edition?.photo} matches={p.official} kind={kind} rating={kind==='singles'?p.duprSingles:p.duprDoubles} receipt={receipt} onShare={()=>go('players')} go={go} previewProfileId={p.profileId??p.playerId}/>
   {chapter&&<div className="page home-studio-results"><div className="section-title"><div><span className="eyebrow">{chapter.name} · {chapter.kind}</span><h3>The matches behind the story.</h3></div><a className="text-button" {...studioLink(go,'public-player',p.profileId??p.playerId)}>All tournament results</a></div><StudioMatchList matches={chapter.matches.slice(0,3)} onMatch={()=>go('public-player',p.profileId??p.playerId)}/></div>}
  </div>:<div className="card home-studio-empty"><h3 className="disp">Your player history starts here.</h3><p className="mut">{state.loading?'Opening a published player dashboard…':'Find your public profile or sign in to your private Studio.'}</p><div className="row" style={{gap:12,flexWrap:'wrap'}}><a className="btn ghost" {...studioLink(go,'players')}>Find your profile</a><a className="tlink" {...studioLink(go,'club-player-studio')}>Open Player Studio</a></div></div>}
 </div>;
}
