import type {OfficialMatch} from '../../club/playerStudio';
import {matchKind,matchWon,studioRecord} from './records';
import {eventChapters,gameRallies,matchMoment,studioOpponent,studioScore,studioStage} from './studioMoments';
import {StudioMiniDna} from './StudioReplay';

/** Short event name for the finish badge: the chapter's own tournament, without filler words ("Pickleball", "Tournament", the year). */
export function badgeEventName(name:string){
 const short=name.replace(/\b(pickleball|tournament|20\d\d)\b/gi,' ').replace(/\s+/g,' ').trim();
 return short||name.trim();
}
export function StudioFinishBadge({event,finish}:{event:string;finish:string}){
 const label=finish==='Quarter-final'?'Quarter-finalist':finish==='Semi-final'?'Semi-finalist':finish==='Pool stage'?'Played':finish;
 return <div className="studio-v3-finish" aria-label={`${event} · ${label}`}><svg width="40" height="40" viewBox="0 0 100 100" aria-hidden="true"><path d="M62 86H32A18 18 0 0 1 14 68V32A18 18 0 0 1 32 14H68A18 18 0 0 1 86 32V62" fill="none" stroke="#F1F4EA" strokeWidth="10"/><path d="M28 50H72" stroke="#D9F24A" strokeWidth="3"/><circle cx="83" cy="83" r="11" fill="#D9F24A"/></svg><span>{event}<br/>{label||'Played'}</span></div>;
}
export function StudioV3Record({matches}:{matches:OfficialMatch[]}){
 const r=studioRecord(matches),rallies=matches.flatMap(m=>m.games.flatMap((_g,i)=>gameRallies(m,i).map(p=>({won:p.winner===m.mySide})))),best=Math.max(0,...matches.map(m=>matchMoment(m).run));
 return <section className="section-space" aria-label="Record"><div className="v3-section-rule"><span>02</span><h2>Record</h2><small>Referee-confirmed results</small></div><div className="v3-record"><h3>Your tournament record.</h3><div className="v3-record-numbers">{[[r.played?`${r.wins}–${r.played-r.wins}`:'—','Record'],[r.rate===undefined?'—':r.rate+'%','Win rate'],[best||'—','Best scoring run'],[rallies.length?Math.round(rallies.filter(p=>p.won).length/rallies.length*100)+'%':'—','Rallies won · tracked games']].map(([value,label])=><div key={label}><b>{value}</b><small>{label}</small></div>)}</div><div className="v3-form"><span>Form</span>{matches.map(m=><span className={matchWon(m)?'won':'lost'} key={m.id} aria-label={`${matchWon(m)?'Won':'Lost'} ${studioScore(m)} v ${studioOpponent(m)}`}>{matchWon(m)?'W':'L'}</span>)}</div></div></section>;
}
export function StudioV3Journey({matches,onMatch}:{matches:OfficialMatch[];onMatch:(m:OfficialMatch)=>void}){
 return <section className="section-space" aria-label="Your tournament journey"><div className="v3-section-rule"><span>03</span><h2>Your tournament journey</h2></div><div className="v3-journey">{matches.map(m=><details key={m.id}><summary><span><small>{studioStage(m)} · {matchKind(m)}</small><strong>v {studioOpponent(m)}</strong></span><span className="v3-journey-dna"><StudioMiniDna match={m}/></span><b>{studioScore(m)}<small>{matchWon(m)?'Won':'Lost'}</small></b></summary><div className="v3-journey-detail"><p>{matchMoment(m).line}</p><button type="button" className="secondary" onClick={()=>onMatch(m)}>Open match replay</button></div></details>)}</div></section>;
}
export function StudioV3TournamentDna({matches,onMatch}:{matches:OfficialMatch[];onMatch:(m:OfficialMatch)=>void}){
 const chapter=eventChapters(matches)[0];if(!chapter)return null;
 return <section className="section-space" aria-label="Tournament DNA"><div className="v3-section-rule"><span>04</span><h2>Tournament DNA</h2><small>Your collectible</small></div><div className="v3-tournament-dna"><span className="eyebrow">{chapter.name} · {chapter.kind}</span><h3>My latest chapter.</h3><p>Every recorded rally from this matchday. Each mark follows your point of view.</p><div className="v3-ledger">{chapter.matches.map(m=><button type="button" key={m.id} onClick={()=>onMatch(m)}><span><small>{studioStage(m)}</small><strong>v {studioOpponent(m)}</strong></span><StudioMiniDna match={m}/><b>{studioScore(m)}</b></button>)}</div><div className="dna-legend"><span><i/>You scored</span><span><i className="them"/>They scored</span><span><i className="serve"/>Short marks: serve changes</span></div></div></section>;
}
export function StudioV3HeadToHead({matches,onMatch}:{matches:OfficialMatch[];onMatch:(m:OfficialMatch)=>void}){
 const close=matches.filter(m=>!matchWon(m)).sort((a,b)=>Math.min(...a.games.map(g=>Math.abs(g.a-g.b)))-Math.min(...b.games.map(g=>Math.abs(g.a-g.b))))[0];if(!close)return null;
 return <section className="section-space" aria-label="Head to head"><div className="v3-section-rule"><span>05</span><h2>Head to head</h2></div><div className="v3-head-to-head"><div><span className="eyebrow">Closest loss</span><h3>The rematch<br/>to chase.</h3><p>v {studioOpponent(close)} · {close.tournament}</p><button type="button" className="secondary" onClick={()=>onMatch(close)}>Review the closest match</button></div><strong>{studioScore(close)}<small>Referee-confirmed</small></strong></div></section>;
}
