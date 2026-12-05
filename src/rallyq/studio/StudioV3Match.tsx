import {useState,type ReactNode} from 'react';
import type {OfficialMatch} from '../../club/playerStudio';
import {EmbeddedReceiptCard} from '../receipts/EmbeddedReceiptCard';
import type {PlayerReceipt} from '../receipts/playerReceipts';
import {matchWon,studioRecord} from './records';
import {eventChapters,gameRallies,matchMoment,studioOpponent,studioScore,studioStage} from './studioMoments';
import {StudioMiniDna,StudioReplay} from './StudioReplay';

/** The public link to a player's Studio, for WhatsApp and Copy link. */
export const studioProfileUrl=(profileId?:string)=>profileId?location.origin+location.pathname+'#/public-player/'+encodeURIComponent(profileId):location.href;

function ShareRow({url,name,onShare,shareLabel}:{url:string;name:string;onShare:()=>void;shareLabel:string}){
 const[copied,setCopied]=useState(false);
 const copy=()=>{void navigator.clipboard?.writeText(url).then(()=>{setCopied(true);setTimeout(()=>setCopied(false),2000);},()=>undefined);};
 return <div className="actions v3-share-row"><button type="button" className="primary" onClick={onShare}>{shareLabel}</button><a className="secondary" href={'https://wa.me/?text='+encodeURIComponent(`${name} on RallyQ: ${url}`)} target="_blank" rel="noreferrer">WhatsApp</a><button type="button" className="secondary" onClick={copy} aria-live="polite">{copied?'Copied':'Copy link'}</button></div>;
}

/** V3 "01 Match memory": the replay on the left, the living player card on the right. */
export function StudioV3Memory({match,matches,onPick,receipt,profileId,name,onShare,action}:{match:OfficialMatch;matches:readonly OfficialMatch[];onPick:(m:OfficialMatch)=>void;receipt?:PlayerReceipt;profileId?:string;name:string;onShare:()=>void;action?:ReactNode}){
 const url=studioProfileUrl(profileId);
 return <section className="section-space" aria-label="Match memory"><div className="v3-section-rule"><span>01</span><h2>Match memory</h2><small>Picked from your day</small>{action}</div>
  <div className={'v3-memory-grid'+(receipt?'':' no-card')}><StudioReplay key={match.id} match={match} q={!receipt} chips={{matches,onPick}}/>
   {receipt&&<aside className="v3-card-panel" aria-label="Your living player card"><span className="eyebrow">Your living player card</span><div className="v3-card-frame"><EmbeddedReceiptCard receipt={receipt}/></div><ShareRow url={url} name={name} onShare={onShare} shareLabel="Share Match DNA"/><small className="v3-card-url">{url.replace(/^https?:\/\//,'')}</small></aside>}
  </div></section>;
}

/** V3 "Put it on your story": two 9:16 story previews built from the same recorded rallies. */
export function StudioV3Story({name,match,matches,receipt,profileId,onShare}:{name:string;match?:OfficialMatch;matches:readonly OfficialMatch[];receipt?:PlayerReceipt;profileId?:string;onShare:()=>void}){
 const first=name.split(/\s+/)[0],chapter=eventChapters(matches)[0],moment=match&&matchMoment(match),url=studioProfileUrl(profileId);
 if(!chapter)return null;
 return <section className="section-space v3-story-panel" aria-label="Share your Match DNA"><div className="v3-story-copy"><span className="eyebrow">Share your Match DNA</span><h2>Put it on your story, {first}.</h2><p>Two 9:16 stories, ready for Instagram or WhatsApp: your best match as one statement, and your whole day as Tournament DNA.</p><ShareRow url={url} name={name} onShare={onShare} shareLabel="Share Match DNA"/>{receipt&&<div className="actions"><a className="secondary" href={receipt.href.split('#')[0]+'?story=1#'+receipt.slug}>Save Tournament DNA</a><a className="text-button" href={receipt.href}>Open Tournament Receipt</a></div>}<p className="privacy-statement">Personal notes and practice are never on a share image.</p></div>
  <div className="v3-story-phones" aria-hidden="true">
   {moment&&<div className="v3-phone"><small>RallyQ · Match DNA</small><b className="v3-phone-title">{moment.run>=5?'On a run.':'On the record.'}</b><strong>{moment.score}</strong><StudioMiniDna match={moment.match}/><span>{name}</span><small>{chapter.name}</small></div>}
   <div className="v3-phone"><small>RallyQ · Tournament DNA</small><b className="v3-phone-title">{eventChapters(matches).length>1?'My latest chapter.':'My first chapter.'}</b>{chapter.matches.slice(0,5).map(m=><div className="v3-phone-row" key={m.id}><StudioMiniDna match={m}/><em>{studioScore(m)}</em></div>)}<span>{name}</span><small>{chapter.record.wins}–{chapter.record.played-chapter.record.wins} · {chapter.record.finish}</small></div>
  </div></section>;
}

/** V3 "04 Tournament DNA": every match of the day, point by point. */
export function StudioV3Chapter({matches,onMatch}:{matches:readonly OfficialMatch[];onMatch:(m:OfficialMatch)=>void}){
 const chapters=eventChapters(matches),chapter=chapters[0];if(!chapter)return null;
 const points=chapter.matches.reduce((n,m)=>n+m.games.reduce((s,g)=>s+g.a+g.b,0),0),r=studioRecord(chapter.matches);
 return <section className="section-space" aria-label="Tournament DNA"><div className="v3-section-rule"><span>04</span><h2>Tournament DNA</h2><small>Your collectible</small></div><div className="v3-tournament-dna"><div className="v3-chapter-head"><div><span className="eyebrow">{chapter.name} edition · No. {String(chapters.length).padStart(2,'0')}</span><h3>{chapters.length>1?'My latest chapter.':'My first chapter.'}</h3><p>Every match of your day, point by point. Your next RallyQ event becomes No. {String(chapters.length+1).padStart(2,'0')}.</p></div><div className="v3-chapter-stats"><div><b>{r.played}</b><small>Matches</small></div><div><b>{r.wins}</b><small>Wins</small></div><div><b>{points}</b><small>Points played</small></div></div></div><div className="v3-ledger">{chapter.matches.map(m=><button type="button" key={m.id} className={matchWon(m)?'won':'lost'} onClick={()=>onMatch(m)}><span><small>{studioStage(m)}</small><strong>v {studioOpponent(m)}</strong></span>{gameRallies(m).length?<StudioMiniDna match={m}/>:<small>Final score only</small>}<b>{studioScore(m)}</b></button>)}</div></div></section>;
}

/** V3 "05 Head to head" and "06 Court passport", side by side. */
export function StudioV3Rivals({matches,onMatch}:{matches:readonly OfficialMatch[];onMatch:(m:OfficialMatch)=>void}){
 const chapters=eventChapters(matches);if(!chapters.length)return null;
 const close=matches.filter(m=>!matchWon(m)).sort((a,b)=>Math.min(...a.games.map(g=>Math.abs(g.a-g.b)))-Math.min(...b.games.map(g=>Math.abs(g.a-g.b))))[0];
 const stamps=[...chapters].reverse();
 return <div className="v3-rivals-grid">
  <section className="section-space" aria-label="Head to head"><div className="v3-section-rule"><span>05</span><h2>Head to head</h2></div><div className="v3-head-to-head">{close?<><div><span className="eyebrow">Closest loss · the rematch to chase</span><strong>{studioScore(close)}</strong><p>v {studioOpponent(close)}</p></div><button type="button" className="secondary" onClick={()=>onMatch(close)}>Review it</button></>:<div><span className="eyebrow">Unbeaten on the record</span><p>No losses yet. Your next opponent is the rivalry.</p></div>}</div></section>
  <section className="section-space" aria-label="Court passport"><div className="v3-section-rule"><span>06</span><h2>Court passport</h2><small>Numbered collectibles</small></div><div className="v3-passport"><p>Stamp No. {String(stamps.length).padStart(2,'0')} is yours. Every RallyQ event you play adds the next number.</p><div className="v3-stamps">{stamps.map((c,i)=><span className="stamp" key={c.id}><b>No. {String(i+1).padStart(2,'0')}</b>{c.name.replace(/\b(pickleball|tournament)\b/gi,'').trim()}<small>{new Date(c.date+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</small></span>)}<span className="stamp next"><b>Your</b>next event</span>{stamps.length<3&&<span className="stamp empty">?</span>}{stamps.length<2&&<span className="stamp empty">?</span>}</div></div></section>
 </div>;
}
