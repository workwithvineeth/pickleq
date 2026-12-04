import {useEffect,useState} from 'react';
import type {Go} from '../../navigation';
import type {OfficialMatch} from '../../club/playerStudio';
import {useLoad} from '../../club/screens/common';
import {PublicShell} from '../shell/Shell';
import {receiptsForPlayers} from '../receipts/playerReceipts';
import {loadPublicPlayer,samplePublicPlayer} from '../private/backend';
import {PlayerCardDialog,type CardRequest} from './PlayerCardDialog';
import {PlayerRecord,LivePlayerMatch} from './AthleteCover';
import {studioEdition} from './studioEditions';
import {eventChapters,featuredMoment} from './studioMoments';
import {matchKind} from './records';
import {profileOrigin,rememberProfileOrigin} from './claimContext';
import {StudioReplay} from './StudioReplay';
import {StudioCollection,StudioExperience,StudioHero,StudioMatchDialog,StudioMatchList,StudioSeasonBook,studioLink} from './StudioExperience';

/** The visitor projection has no private store, notes or journal components. */
export function PublicStudioExperience({playerId,go}:{playerId?:string;go:Go}){
 const[tab,setTab]=useState('home'),[kind,setKind]=useState<'singles'|'doubles'>(),[match,setMatch]=useState<OfficialMatch>(),[card,setCard]=useState<CardRequest>();
 const state=useLoad(async()=>playerId?loadPublicPlayer(playerId):samplePublicPlayer(),[playerId]);
 useEffect(()=>{const p=state.data;if(!p)return;const origin=profileOrigin([p.playerId,p.profileId??'',...p.rosterIds??[]]);if(origin)rememberProfileOrigin(p.profileId??p.playerId,origin.href,origin.label);},[state.data]);
 if(!state.data)return <PublicShell go={go} active="studio"><h1>{state.loading?'Loading player profile…':'Player not found'}</h1><p>{state.loading?'Opening the official tournament record.':"This profile isn't available."}</p><a className="btn" {...studioLink(go,'players')}>Find players</a></PublicShell>;
 const p=state.data,receipt=receiptsForPlayers([p.playerId,...p.rosterIds??[],...p.official.map(m=>m.me)])[0],edition=studioEdition(receipt);
 const format=kind??edition?.kind??(p.official.length&&p.official.every(m=>matchKind(m)==='singles')?'singles':'doubles');
 const featured=featuredMoment(p.official,format),chapters=eventChapters(p.official),chapter=chapters.find(c=>c.matches.some(m=>m.id===featured?.match.id));
 const photo=p.photoUrl||edition?.photo;
 const origin=profileOrigin([p.playerId,p.profileId??'',...p.rosterIds??[]]);
 const share=(m?:OfficialMatch)=>{if(receipt&&!m){location.assign(receipt.href.split('#')[0]+'?story=1&return='+encodeURIComponent(location.hash)+'#'+receipt.slug);}else setCard({playerId:playerId??p.playerId,matchId:m?.id,sample:!playerId,story:!m});};
 return <StudioExperience go={go} publicView profileId={p.profileId??p.playerId} tab={tab} onTab={next=>{setTab(next);scrollTo({top:0,behavior:'instant'});}} photo={photo} mine={p.mine} claimed={p.claimed}>
  {origin&&<div className="page"><a className="text-button" href={origin.href}>{origin.label}</a></div>}
  {!playerId&&<div className="page"><span className="pill">Demo profile</span><p className="public-data-note">Sample data for preview only.</p></div>}
  {tab==='home'&&<><StudioHero publicView name={p.name} club={[p.club,p.city].filter(Boolean).join(' · ')} photo={photo} matches={p.official} kind={format} rating={format==='singles'?p.duprSingles:p.duprDoubles} receipt={receipt} onShare={()=>share()} go={go}>{p.liveEvents?.map(event=><LivePlayerMatch key={event.slug} {...event}/>)}</StudioHero><div className="page"><div className="studio-format-picker" role="group" aria-label="Featured match format">{(['singles','doubles'] as const).map(k=><button key={k} type="button" aria-pressed={format===k} onClick={()=>setKind(k)}>{k==='singles'?'Singles':'Doubles'}</button>)}</div>{featured&&<section className="section-space"><div className="section-title"><div><span className="eyebrow">A moment from the record</span><h2>Match memory.</h2></div><p>{chapter?.name} · {chapter?.kind}. Every replay mark comes from the referee’s record.</p></div><StudioReplay key={featured.match.id} match={featured.match}/></section>}{chapter&&<section className="section-space"><div className="section-title"><div><span className="eyebrow">Tournament record</span><h2>{chapter.name}</h2></div><button type="button" className="secondary" onClick={()=>setTab('results')}>All tournament results</button></div><details className="v3-public-results"><summary>Explore all {chapter.matches.length} matches</summary><StudioMatchList matches={chapter.matches} onMatch={setMatch}/></details><div className="studio-opponent-links" aria-label="Players in this event">{[...new Map(chapter.matches.flatMap(m=>[...m.sideA,...m.sideB]).filter(person=>![p.playerId,...p.rosterIds??[],...p.official.map(m=>m.me)].includes(person.id)).map(person=>[person.id,person])).values()].map(person=><a key={person.id} {...studioLink(go,"public-player",person.id)}>{person.name}</a>)}</div></section>}<StudioCollection receipt={receipt} onShare={()=>share()}/>{!p.official.length&&<section className="section-space" aria-label="Tournament results"><h2>No tournament results yet</h2><p>Referee-scored tournament matches will appear here when results are saved.</p></section>}</div></>}
  {tab==='results'&&<div className="page"><header className="page-heading"><span className="eyebrow">Public / Official results</span><h1>The tournament<br/>record.</h1><p>Singles and doubles keep their own scores. Open a match to replay its recorded rallies.</p></header>{chapters.map(c=><section className="section-space" key={c.id}><div className="section-title"><div><span className="eyebrow">{c.kind} · {c.date} · {c.club}</span><h2>{c.name}</h2></div><p>{c.record.wins} wins · {c.record.played-c.record.wins} losses · {c.record.finish}</p></div><StudioMatchList matches={c.matches} onMatch={setMatch}/></section>)}<PlayerRecord player={p} format={format} onFormat={setKind}/></div>}
  {tab==='collection'&&<div className="page"><header className="page-heading"><span className="eyebrow">Public / Tournament collection</span><h1>The days<br/>on the record.</h1><p>Your published tournament editions, in one place.</p></header><StudioCollection receipt={receipt} onShare={()=>share()}/><StudioSeasonBook publicView matches={p.official} onMatch={setMatch} go={go}/></div>}
  {tab==='club'&&<div className="page"><header className="page-heading"><span className="eyebrow">The court behind the story</span><h1>Your court.<br/>Your people.</h1><p>The clubs and tournament hosts in {p.name}’s official record.</p></header><section className="section-space"><div className="book-page-grid">{[...new Set(p.official.map(m=>m.club))].map(club=><article className="card-panel" key={club}><span className="eyebrow">Tournament host</span><h2>{club}</h2><p>{p.official.filter(m=>m.club===club).length} official matches recorded.</p><div className="actions"><a className="primary" {...studioLink(go,'events')}>Explore club events</a></div></article>)}</div></section></div>}
  {match&&<StudioMatchDialog key={match.id} match={match} onClose={()=>setMatch(undefined)}><StudioReplay match={match}/><div className="actions"><button type="button" className="secondary" onClick={()=>share(match)}>Share match result</button></div></StudioMatchDialog>}
  {card&&<PlayerCardDialog request={card} onClose={()=>setCard(undefined)}/>}
 </StudioExperience>;
}
