import {useEffect,useState} from 'react';
import type {OfficialMatch} from '../../club/playerStudio';
import {LivingQ} from '../arena/LivingQ';
import type {Rally} from '../arena/rallies';
import {gameRallies,matchMoment,replayScore,studioOpponent,studioStage,turningPoint} from './studioMoments';

function PerspectiveDna({rallies,side,cursor=rallies.length}:{rallies:readonly Rally[];side:'A'|'B';cursor?:number}){
 return <div className="dna-strip" role="img" aria-label={`${rallies.length} recorded rallies, from the player's perspective`}>{rallies.map((r,i)=><i key={i} className={(r.winner===side?(r.outcome==='point'?'s':'b'):(r.outcome==='point'?'x':'l'))+(i>=cursor?' future':'')} title={`Rally ${i+1} · ${r.winner===side?'Player':'Opponent'} won · ${r.outcome==='point'?'scoring point':'serve change'}`}/>)}</div>;
}
export function StudioMiniDna({match}:{match:OfficialMatch}){const r=gameRallies(match);return r.length?<div className="mini-dna"><PerspectiveDna rallies={r} side={match.mySide}/></div>:<small>Final score only · no rally sequence</small>;}

/** Every replay mark comes from validated referee history. No history means no reconstructed animation. */
export function StudioReplay({match,compact=false}:{match:OfficialMatch;compact?:boolean}){
 const moment=matchMoment(match),rallies=moment.rallies;
 const[cursor,setCursor]=useState(rallies.length),[playing,setPlaying]=useState(false);
 useEffect(()=>{setCursor(rallies.length);setPlaying(false);},[match.id,rallies.length]);
 useEffect(()=>{if(!playing)return;const timer=setInterval(()=>setCursor(c=>{if(c>=rallies.length){setPlaying(false);return c;}return c+1;}),260);return()=>clearInterval(timer);},[playing,rallies.length]);
 useEffect(()=>{const stop=()=>{if(document.hidden)setPlaying(false);};document.addEventListener('visibilitychange',stop);return()=>document.removeEventListener('visibilitychange',stop);},[]);
 const visible=rallies.slice(0,cursor).map(r=>({...r,winner:r.winner===match.mySide?'A' as const:'B' as const}));
 return <section className={compact?'memory-layout compact-memory':'memory-layout'} aria-label="Recorded match replay">
  <article className="moment-panel"><span className="pill soft">{studioStage(match)} · {match.kind==='doubles'?'Doubles':'Singles'} · v {studioOpponent(match)}</span><h2 className="moment-headline">{moment.title}</h2><p>{moment.line}</p>
   {rallies.length>0?<><PerspectiveDna rallies={rallies} side={match.mySide} cursor={cursor}/><div className="dna-legend"><span><i/>Player scored</span><span><i className="them"/>Opponent scored</span><span><i className="serve"/>Short marks: serve changes</span></div><div className="replay-controls"><button type="button" className="quiet" onClick={()=>{if(playing){setPlaying(false);return;}if(cursor>=rallies.length)setCursor(0);setPlaying(true);}}>{playing?'Pause':'Replay'}</button><input type="range" min={0} max={rallies.length} value={cursor} aria-label="Replay recorded match" onChange={e=>{setPlaying(false);setCursor(Number(e.target.value));}}/></div><div className="spread"><p className="replay-caption" aria-live="polite">{cursor===rallies.length?'Confirmed final':`Rally ${cursor} of ${rallies.length}`} · {replayScore(rallies,cursor,match.mySide)}{match.games.length>1?` · Game ${moment.game+1}`:''}</p><button type="button" className="text-button" onClick={()=>{setPlaying(false);setCursor(turningPoint(rallies,match.mySide));}}>Turning point</button></div></>:<p className="public-data-note">Final score only. No rally sequence was captured for this match.</p>}
   <details className="moment-evidence"><summary>From the record · how to read this</summary><p>{match.tournament} · {match.playedOn} · {moment.score}. Only recorded scoring points count toward a scoring run. The sequence does not establish which shots were hit or why a run happened.</p></details>
  </article><aside className="q-companion" aria-label="Living Q match signature"><span className="eyebrow">Living Q · Match signature</span><div className="q-replay-mark" style={{'--sea':'var(--lime)','--tide':'#91a595'} as import('react').CSSProperties}><LivingQ rallies={visible} confirmed={cursor===rallies.length}/></div><div className="q-score">{rallies.length?replayScore(rallies,cursor,match.mySide):moment.score}</div><p>{rallies.length?'Recorded replay · referee-confirmed result':'Final score only'}</p><small>Lime / outward: player won<br/>Grey / inward: opponent won</small></aside>
 </section>;
}
