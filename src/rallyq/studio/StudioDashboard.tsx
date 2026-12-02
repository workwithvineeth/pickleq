import type {ReactNode} from 'react';
import type {Go} from '../../navigation';
import type {MyRallyStudio} from '../private/backend';
import {receiptsForPlayers} from '../receipts/playerReceipts';
import {EmbeddedReceiptCard} from '../receipts/EmbeddedReceiptCard';
import {QMark,ModeButton,signOutTo} from '../shell/Shell';
import {PrototypeScreen} from '../PrototypeScreen';
import {ClaimStudio} from './ClaimStudio';
import {StudioProfileFinder} from './StudioProfileFinder';
import {MyTournaments} from './MyTournaments';
import {studioRecord} from './records';
import {studioSection} from './studioSections';
import {friendlyDate} from '../../club/dates';
import './studioDashboard.css';

const frame='<x-dc><div class="{{rqCls}}">{{content}}</div></x-dc>';
interface Props{go:Go;section?:string;data:MyRallyStudio;cover:ReactNode;latest:ReactNode;panels:Record<'Overview'|'Log'|'Compare'|'Diary'|'Goals'|'Sharing',ReactNode>;selectedGame:ReactNode;matchNavigation:ReactNode;onMatch:(id:string)=>void;onShareMatch:(id:string,playerId:string)=>void}
export function StudioDashboard({go,section,data,cover,latest,panels,selectedGame,matchNavigation,onMatch,onShareMatch}:Props){
 const current=studioSection(section),me=data.official.players[0],official=data.official.official;
 const receipt=receiptsForPlayers([...data.official.players.flatMap(p=>p.rosterIds??[p.playerId]),...official.map(m=>m.me)])[0];
 const publicId=me?.profileId??me?.playerId;
 const link=(tab:Parameters<Go>[0],id?:string)=>({href:'#/'+tab+(id?'/'+encodeURIComponent(id):''),onClick:(e:{preventDefault:()=>void})=>{e.preventDefault();go(tab,id);}});
 const grouped=new Map<string,typeof official>();for(const match of official)grouped.set(match.tournamentId,[...(grouped.get(match.tournamentId)??[]),match]);
 const events=[...grouped.values()].map(matches=>({matches,name:matches[0].tournament,date:matches[0].playedOn,record:studioRecord(matches)}));
 const home=()=>go('club-player-studio');
 const content=<div className="studio-dashboard">
  <header className="studio-top"><a className="brand" href="#/club-player-studio" aria-label="RallyQ: My Player Studio home" onClick={e=>{e.preventDefault();home();}}><QMark size={28}/><span className="word">RallyQ</span></a><span className="studio-private-label">My Studio · private</span>
   <nav className="studio-account" aria-label="Studio account"><ModeButton/><a {...link('club-player-studio','profile')}>Account & DUPR</a><button type="button" className="tlink" onClick={()=>void signOutTo(go)}>Sign out</button></nav>
  </header>
  <nav className="studio-main-tabs" aria-label="Player Studio">
   {(['home','events','practice','club'] as const).map(tab=><a key={tab} {...link('club-player-studio',tab==='home'?undefined:tab)} aria-current={current===tab?'page':undefined}>{tab[0].toUpperCase()+tab.slice(1)}</a>)}
  </nav>
  <main className="studio-content">
   {current==='home'&&<>
    {me?<div className="studio-home-grid">
     <aside>{receipt?<EmbeddedReceiptCard receipt={receipt}/>:cover}</aside>
     <div className="studio-stack"><section className="card studio-welcome"><span className="cap">Your game, on the record</span><h1>{me.name}</h1><p>{receipt?'Your latest tournament receipt is ready. Keep your matches, practice and next event together.':'Your official matches and private practice, together in your Studio.'}</p>
      <div className="row studio-actions"><a className="btn" {...link('club-player-studio','events')}>My tournaments</a><a className="btn ghost" {...link('club-player-studio','practice')}>Log a session</a>{publicId&&<a className="tlink" {...link('public-player',publicId)}>View my public profile</a>}</div>
     </section>{latest}<MyTournaments go={go}/></div>
    </div>:<><section className="studio-first-run"><span className="cap">Your player history starts here</span><h1>Bring your matchdays home.</h1><p>Find your existing player profile to connect your tournament cards and results. Your practice remains private.</p><div className="row studio-actions"><a className="btn" {...link('club-player-studio','practice')}>Log a session</a><a className="btn ghost" {...link('events')}>Find a tournament</a></div></section><StudioProfileFinder go={go}/><ClaimStudio go={go} claimed={0}/></>}
   </>}
   {current==='events'&&<>
    <div className="studio-section-heading"><span className="cap">Before, during and after</span><h1>My events</h1><p>Upcoming entries and the official record of your completed matchdays.</p></div><MyTournaments go={go}/>
    {receipt&&<section className="card studio-receipt-link"><div><span className="cap">Your Tournament Receipt</span><h2>{receipt.event}</h2><p>{friendlyDate(receipt.date)} · {receipt.club}</p></div><a className="btn" href={receipt.href}>Open my Receipt</a></section>}
    {events.length>0?<section className="card"><h2>Completed tournaments</h2><div className="studio-event-list">{events.map(event=><article key={event.matches[0].tournamentId}><div><h3>{event.name}</h3><p>{friendlyDate(event.date)} · {event.record.wins} wins · {event.record.played-event.record.wins} losses</p></div><button className="btn ghost" type="button" onClick={()=>onMatch(event.matches[0].id)}>Review matches</button></article>)}</div></section>:<StudioProfileFinder go={go}/>}
    {official.length>0&&<section className="studio-match-review" id="studio-match-overview" tabIndex={-1} aria-label="Match review"><div className="card"><h2>Match overview</h2>{selectedGame}{matchNavigation}<div className="studio-match-picker">{official.map(m=><button className="tab" type="button" key={m.id} onClick={()=>onMatch(m.id)}>{m.tournament} · {m.stage} · {m.games.map(g=>m.mySide==='A'?`${g.a}–${g.b}`:`${g.b}–${g.a}`).join(' / ')}</button>)}</div></div>{panels.Overview}<div className="studio-match-shares">{official.map(m=><button type="button" className="btn ghost" key={m.id} onClick={()=>onShareMatch(m.id,m.me)}>Share {m.tournament} · {m.stage} result</button>)}</div></section>}
   </>}
   {current==='practice'&&<>
    <div className="studio-section-heading"><span className="cap">Self-logged · only you</span><h1>Practice</h1><p>Log a session, revisit your diary and keep your next goal in view.</p></div>
    <div className="studio-practice-grid"><div>{panels.Log}</div><div className="studio-stack"><details className="studio-details" open><summary>My diary</summary>{panels.Diary}</details><details className="studio-details" open><summary>Goals and coaching</summary>{panels.Goals}</details>{official.length>0&&data.practice.length>0&&<details className="studio-details"><summary>Practice vs tournament</summary>{panels.Compare}</details>}</div></div>
   </>}
   {current==='club'&&<>
    <div className="studio-section-heading"><span className="cap">Back to the court</span><h1>Club</h1><p>Your next club night and the venues where your matches live.</p></div>
    <section className="card"><h2>Find your next matchday</h2><p>Explore listed events or manage your existing tournament entries.</p><div className="row studio-actions"><a className="btn" {...link('events')}>Explore club events</a><a className="btn ghost" {...link('my-entries')}>My entries</a><a className="tlink" {...link('club')}>My clubs</a></div></section>
    {me&&<section className="card"><h2>Your tournament clubs</h2><div className="studio-club-list">{[...new Set(data.official.players.map(p=>p.club))].map(club=><span className="chip" key={club}>{club}</span>)}</div></section>}
   </>}
   {current==='sharing'&&<><div className="studio-section-heading"><span className="cap">Profile & sharing</span><h1>You control your private details.</h1></div>{panels.Sharing}<section className="card"><h2>Player photo</h2>{cover}</section></>}
  </main>
  <footer className="studio-footer"><a {...link('club-player-studio','sharing')}>Profile & sharing</a><a {...link('players')}>Find players</a><a {...link('receipts')}>Tournament Receipts</a><a href="#/home">RallyQ website</a></footer>
 </div>;
 return <PrototypeScreen name="MyStudio" source={frame} go={go} values={{content}}/>;
}
