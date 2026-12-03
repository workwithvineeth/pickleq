import {useState} from 'react';
import type {Go} from '../../navigation';
import {lookupDuprProfile,normalizeDuprId,validDuprId,type DuprProfile} from './studioProfiles';

export function StudioProfileFinder({go}:{go:Go}){
 const[id,setId]=useState(''),[profile,setProfile]=useState<DuprProfile|null>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const find=async()=>{setError('');setProfile(undefined);if(!validDuprId(id)){setError('Enter your DUPR ID: 3 to 20 letters or numbers.');return;}setBusy(true);try{setProfile(await lookupDuprProfile(id));}catch(e){setError(e instanceof Error?e.message:'Could not find the profile.');}finally{setBusy(false);}};
 return <section className="card studio-profile-finder" aria-label="Find my existing Studio">
  <span className="cap">Already played a RallyQ event?</span><h2>Find your existing Studio.</h2>
  <p>Use your DUPR ID to find your player identity. Verify it with the email on your entry or your organiser’s private claim link.</p>
  <form onSubmit={e=>{e.preventDefault();void find();}} className="studio-find-row">
   <label>DUPR ID<input className="inp" aria-label="Find my Studio by DUPR ID" value={id} maxLength={20} autoCapitalize="characters" onChange={e=>{setId(normalizeDuprId(e.target.value));setProfile(undefined);setError('');}}/></label>
   <button className="btn" type="submit" disabled={busy}>{busy?'Finding…':'Find my profile'}</button>
  </form>
  {error&&<p role="alert">{error}</p>}
  {profile===null&&<p role="status">No existing profile found for that ID. A player profile is created from your tournament entry; you can keep logging practice here.</p>}
  {profile&&<div className="studio-found-profile" role="status"><h3>{profile.name}</h3><p>{profile.mine?'This Studio is already linked to your account.':profile.claimed?'This Studio has already been claimed. Sign in to the linked account or contact the organiser.':'Your profile already exists. Claim it instead of creating a duplicate.'}</p>
   <div className="row" style={{gap:10,flexWrap:'wrap'}}>
    {profile.mine?<button className="btn" type="button" onClick={()=>go('club-player-studio')}>Open My Studio</button>:<button className="btn" type="button" onClick={()=>go('club-claim','profile.'+profile.profileId)}>{profile.claimed?'Access this profile':'Claim this profile'}</button>}
    {profile.public&&<a className="tlink" href={'#/public-player/'+profile.profileId} onClick={e=>{e.preventDefault();go('public-player',profile.profileId);}}>View public profile</a>}
   </div>
  </div>}
  <a className="tlink" href="#/players" onClick={e=>{e.preventDefault();go('players');}}>Find players by name</a>
 </section>;
}
