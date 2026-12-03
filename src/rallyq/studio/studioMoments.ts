import type {OfficialMatch} from '../../club/playerStudio';
import {ralliesOf,type Rally} from '../arena/rallies';
import {matchKind,matchWon,studioRecord} from './records';

export const studioScore=(m:OfficialMatch)=>m.games.map(g=>m.mySide==='A'?`${g.a}–${g.b}`:`${g.b}–${g.a}`).join(' · ');
export const studioOpponent=(m:OfficialMatch)=>(m.mySide==='A'?m.sideB:m.sideA).map(p=>p.name).join(' / ')||'Opponent';
export const studioPartner=(m:OfficialMatch)=>(m.mySide==='A'?m.sideA:m.sideB).filter(p=>p.id!==m.me).map(p=>p.name).join(' / ');
export const studioStage=(m:OfficialMatch)=>({pool:'Pool',r32:'Round of 32',r16:'Round of 16',qf:'Quarter-final',sf:'Semi-final',final:'Final',friendly:'Friendly'}[m.stage]);
export const gameRallies=(m:OfficialMatch,g=0)=>ralliesOf(m.games[g],matchKind(m)==='doubles');
/** A scoring run counts points, not serve changes or second-server handoffs. */
export function scoringRun(rallies:readonly Rally[],side:'A'|'B'){
 let best=0,current=0;for(const r of rallies){if(r.outcome!=='point')continue;current=r.winner===side?current+1:0;best=Math.max(best,current);}return best;
}
export function matchMoment(m:OfficialMatch){
 const sequences=m.games.map((_g,i)=>gameRallies(m,i)),run=Math.max(0,...sequences.map(r=>scoringRun(r,m.mySide)));
 const game=sequences.reduce((best,r,i)=>scoringRun(r,m.mySide)>scoringRun(sequences[best],m.mySide)?i:best,0);
 const score=studioScore(m),won=matchWon(m),opponent=studioOpponent(m);
 return{match:m,run,game,rallies:sequences[game]??[],score,opponent,
  title:won&&run>=5?`${run} points. One reply.`:m.stage==='qf'?'The quarter-final.':won?'The finish.':'On the record.',
  line:won&&run>=5?`${run} scoring points in a row against ${opponent}. Finished ${score}.`:`${won?'Won':'Lost'} ${score} against ${opponent}.`,
 };
}
export function eventChapters(matches:readonly OfficialMatch[]){
 const groups=new Map<string,OfficialMatch[]>();for(const m of matches){const key=m.tournamentId+'|'+matchKind(m);groups.set(key,[...(groups.get(key)??[]),m]);}
 return [...groups.values()].map(list=>({id:list[0].tournamentId+'|'+matchKind(list[0]),name:list[0].tournament,date:list[0].playedOn,club:list[0].club,kind:matchKind(list[0]),matches:list,record:studioRecord(list)})).sort((a,b)=>b.date.localeCompare(a.date));
}
export function featuredMoment(matches:readonly OfficialMatch[],kind?:'singles'|'doubles'){
 const chapter=eventChapters(matches).find(c=>!kind||c.kind===kind);if(!chapter)return undefined;
 return chapter.matches.map(matchMoment).sort((a,b)=>Number(matchWon(b.match))-Number(matchWon(a.match))||b.run-a.run||b.rallies.length-a.rallies.length)[0];
}
export function replayScore(rallies:readonly Rally[],cursor:number,side:'A'|'B'){
 let you=0,them=0;for(const r of rallies.slice(0,cursor)){if(r.outcome==='point'){if(r.winner===side)you++;else them++;}}return`${you}–${them}`;
}
export function turningPoint(rallies:readonly Rally[],side:'A'|'B'){
 let you=0,them=0,biggest=0,index=0;for(const[i,r]of rallies.entries()){if(r.outcome==='point'){if(r.winner===side)you++;else them++;}if(them-you>biggest){biggest=them-you;index=i+1;}}return index;
}
