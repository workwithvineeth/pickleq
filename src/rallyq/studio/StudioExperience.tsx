import {useEffect,useState,type CSSProperties,type ReactNode} from 'react';
import type {OfficialMatch} from '../../club/playerStudio';
import type {Go} from '../../navigation';
import {friendlyDate} from '../../club/dates';
import {PrototypeScreen} from '../PrototypeScreen';
import {QMark,ModeButton} from '../shell/Shell';
import {AccountActions} from '../shell/AccountActions';
import {useHome,workspaceRoute} from '../useHome';
import {EmbeddedReceiptCard} from '../receipts/EmbeddedReceiptCard';
import type {PlayerReceipt} from '../receipts/playerReceipts';
import {matchKind,matchWon,studioRecord} from './records';
import {eventChapters,gameRallies,matchMoment,studioOpponent,studioScore,studioStage} from './studioMoments';
import {StudioMiniDna} from './StudioReplay';
import {badgeEventName,StudioFinishBadge} from './StudioV3Sections';
import {UpNextStrip} from './UpNextStrip';
import './plannedStudio.css';
import './studioExperience.css';
import './studioV3.css';
import './studioV3Match.css';

const frame='<x-dc><div class="{{rqCls}}">{{content}}</div></x-dc>';
export function studioLink(go:Go,to:Parameters<Go>[0],id?:string){return{href:'#/'+to+(id?'/'+encodeURIComponent(id):''),onClick:(e:import('react').MouseEvent)=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();go(to,id);}};}
export function StudioExperience({go,publicView=false,profileId,tab,onTab,photo,claimed,mine,children}:{go:Go;publicView?:boolean;profileId?:string;tab:string;onTab?:(tab:string)=>void;photo?:string|null;claimed?:boolean;mine?:boolean;children:ReactNode}){
 const home=useHome(),brandTo=workspaceRoute(home);
 const tabs=publicView?[['home','Profile'],['results','Results'],['collection','Collection'],['club','Club']]:[['home','Home'],['events','Events'],['practice','Practice'],['club','Club']];
 const content=<div className={'studio-experience'+(publicView?' public-studio':'')} style={{'--studio-night-image':`url('${import.meta.env.BASE_URL}receipts/central-november-open/assets/original-1.webp')`,'--studio-day-image':`url('${import.meta.env.BASE_URL}rallyq/court-day.jpg')`} as CSSProperties}>
  <header className="studio-header"><a className="wordmark" {...studioLink(go,brandTo)} aria-label={brandTo==='club-player-studio'?'RallyQ: My Player Studio home':brandTo==='admin'?'RallyQ: Admin dashboard':brandTo==='club'?'RallyQ: my clubs':'RallyQ home'}><QMark size={32}/><span>RallyQ</span></a>
   <nav aria-label="Player Studio">{tabs.map(([id,label])=><a key={id} {...(publicView?{href:'#/public-player/'+profileId,onClick:(e:import('react').MouseEvent)=>{e.preventDefault();onTab?.(id);}}:studioLink(go,'club-player-studio',id==='home'?undefined:id))} aria-current={id===tab?'page':undefined}>{label}</a>)}</nav>
   <div className="header-actions" role="navigation" aria-label="Studio account"><ModeButton/>{publicView?<>{mine?<a className="secondary" {...studioLink(go,'club-player-studio')}>My Studio</a>:profileId?<a className="secondary" {...studioLink(go,'club-claim','profile.'+profileId)}>{claimed?'Recover profile access':'Claim profile'}</a>:<a className="secondary" {...studioLink(go,'players')}>Find players</a>}</>:<><a className="account-settings" {...studioLink(go,'club-player-studio','profile')}>Account & DUPR</a>{photo&&<a className="avatar-button" {...studioLink(go,'club-player-studio','profile')} aria-label="Player account"><img src={photo} alt=""/></a>}</>}<AccountActions go={go} home={home} showDashboard={home.staff||publicView&&!mine}/></div>
  </header>
  <main className="studio-experience-main" id="player-studio-main">{children}<div className="page"><UpNextStrip/></div></main>
  <footer className="site-footer"><a className="wordmark" {...studioLink(go,brandTo)}>RallyQ</a><p>Your game. On the record.</p>{!publicView&&<a className="text-button" {...studioLink(go,'club-player-studio','sharing')}>Profile & sharing</a>}<a className="text-button" {...studioLink(go,'players')}>Find players</a><a className="text-button" {...studioLink(go,'receipts')}>Tournament Receipts</a>{publicView&&mine&&<a className="text-button" {...studioLink(go,'club-player-studio')}>Open My Studio</a>}</footer>
 </div>;
 return <PrototypeScreen className="studio-experience-screen" name={publicView?'Studio':'MyStudio'} source={frame} go={go} values={{content}}/>;
}

/** Hand-made cutouts (transparent tournament-edition art) float in the hero; ordinary uploaded photos are rectangles, so they get the blended photo treatment instead. */
/** True when the top corners of a loaded image are see-through: an uploaded Studio cutout. */
export function hasTransparentCorners(img:HTMLImageElement):boolean{
 try{const c=document.createElement('canvas');c.width=8;c.height=10;const x=c.getContext('2d',{willReadFrequently:true});if(!x)return false;x.drawImage(img,0,0,8,10);
  const d=x.getImageData(0,0,8,10).data;return d[3]<32&&d[(7)*4+3]<32;}catch{return false;}
}
function HeroPhoto({src,alt}:{src:string;alt:string}){
 const[cut,setCut]=useState(()=>isCutoutPhoto(src));
 useEffect(()=>{setCut(isCutoutPhoto(src));},[src]);
 return <img className={cut?'hero-cutout':'hero-photo'} src={src} alt={alt} crossOrigin={/^https?:/.test(src)&&!src.startsWith(location.origin)?'anonymous':undefined} onLoad={e=>{if(!cut&&hasTransparentCorners(e.currentTarget))setCut(true);}} onError={e=>{e.currentTarget.style.visibility='hidden';}}/>;
}
/** The host club's logo for the hero's "hosted by" line, where RallyQ has it. */
export const hostLogo=(event?:string)=>event&&/central/i.test(event)?import.meta.env.BASE_URL+'receipts/central-november-open/assets/logo.webp':undefined;
export const isCutoutPhoto=(src:string)=>/\/receipts\/[^?#]*\.(webp|png)(?:[?#]|$)/i.test(src);
export function StudioHero({name,club,photo,matches,publicView=false,kind,rating,delta,receipt,onShare,go,children,headingLevel=1,previewProfileId}:{name:string;club:string;photo?:string|null;matches:OfficialMatch[];publicView?:boolean;kind?:'singles'|'doubles';rating?:number;delta?:number;receipt?:PlayerReceipt;onShare:()=>void;go:Go;children?:ReactNode;headingLevel?:1|2;previewProfileId?:string}){
 const chapters=eventChapters(matches),chapter=chapters.find(c=>!kind||c.kind===kind),record=chapter?.record??studioRecord(matches),initials=name.split(/\s+/).map(w=>w[0]).slice(0,3).join('');
 const Title=headingLevel===2?'h2':'h1';
 const close=chapter?.matches.flatMap(m=>m.games.map(g=>({won:m.mySide==='A'?g.a>g.b:g.b>g.a,margin:Math.abs(g.a-g.b)}))).filter(g=>g.margin<=2)??[];
 const tracked=chapter?.matches.flatMap(m=>m.games.map((_g,i)=>gameRallies(m,i))).reduce((n,r)=>n+r.length,0)??0;
 const bestPointRun=chapter?Math.max(0,...chapter.matches.map(m=>matchMoment(m).run)):0;
 return <section className="studio-v3-hero" aria-label={publicView?'Athlete cover':'Private Athlete cover'}>
  <div className="identity-hero">{chapter&&<StudioFinishBadge event={badgeEventName(chapter.name)} finish={record.finish}/>}<span className="hero-ghost" aria-hidden="true">{initials}</span>{photo&&<HeroPhoto src={photo} alt={name}/>}<div className="hero-grid"><div className="hero-copy"><div className="row"><span className="eyebrow">{publicView?'Player profile':'My Player Studio'}</span>{rating===undefined&&<span className="pill">Unrated</span>}{rating!==undefined&&<span className="pill v3-rating">{rating.toFixed(2)} DUPR {kind} · recorded rating{delta!==undefined?` · ${delta>=0?'+':''}${delta.toFixed(2)}`:''}</span>}<span className="pill">{publicView?'Public · Official results':'Private space · Only you'}</span></div><Title aria-label={name}>{name.split(/\s+/).map((word,i)=><span className="v3-name-word" key={i}>{i>0?' ':''}{word}</span>)}</Title><div className="v3-archetype"><strong>{bestPointRun>=8?'THE RUN MAKER':record.finish==='Champion'?'THE CHAMPION':'YOUR GAME. ON RECORD.'}</strong>{bestPointRun>0&&<small>{bestPointRun} scoring points in a row in one match</small>}</div><p>{chapter?`${chapter.kind==='singles'?'Singles':'Doubles'}. ${record.played} referee-confirmed matches${tracked?`, ${tracked} rallies tracked`:''}, all on record.`:'Your official tournament story starts with the next matchday.'}</p><div className="actions">{previewProfileId?<a className="primary" {...studioLink(go,'public-player',previewProfileId)}>Open public Studio</a>:receipt?<a className="primary" href={receipt.href}>{publicView?'Open Tournament Receipt':'Open my tournament receipt'}</a>:<a className="primary" {...studioLink(go,publicView?'events':'club-player-studio',publicView?undefined:'events')}>{publicView?'Explore events':'My tournaments'}</a>}<button type="button" className="secondary" onClick={onShare}>{previewProfileId?'Find my profile':publicView?'Share player card':'Share my player card'}</button></div>{record.finish==="Champion"&&<span className="pill">Champion · {chapter?.name}</span>}<div className="v3-hosted">{hostLogo(chapter?.name)&&<img src={hostLogo(chapter?.name)} alt=""/>}<span><strong>{chapter?.name||club}</strong><small>{[chapter?.club,record.finish,chapter&&friendlyDate(chapter.date)].filter(Boolean).join(' · ')||'Your player history'}</small></span></div></div><div className="v3-hero-stats" aria-label="Tournament numbers"><div><b>{record.played?`${record.wins}–${record.played-record.wins}`:'—'}</b><small>Record</small></div><div><b>{close.length?`${close.filter(g=>g.won).length}/${close.length}`:'—'}</b><small>Close games won</small></div><div><b>{bestPointRun||'—'}</b><small>Best run</small></div></div></div></div>
  {children&&<div className="page">{children}</div>}
 </section>;
}

export function StudioMatchList({matches,onMatch}:{matches:OfficialMatch[];onMatch:(m:OfficialMatch)=>void}){return <div className="mini-match-list">{matches.map(m=><button type="button" key={m.id} className={'mini-match'+(matchWon(m)?'':' lost')} aria-label={`${studioStage(m).toUpperCase()} · ${matchWon(m)?'WON':'LOST'} ${studioScore(m)} v ${studioOpponent(m)}`} onClick={()=>onMatch(m)}><span className="result">{studioStage(m).toUpperCase()} · {matchWon(m)?'WON':'LOST'}</span><span className="score">{studioScore(m)}</span><strong>v {studioOpponent(m)}</strong><small>{matchKind(m)==='doubles'?'Doubles':'Singles'} · {friendlyDate(m.playedOn)}</small><StudioMiniDna match={m}/></button>)}</div>;}

export function StudioSeasonBook({matches,onMatch,go,publicView=false}:{matches:OfficialMatch[];onMatch:(m:OfficialMatch)=>void;go:Go;publicView?:boolean}){
 const chapters=eventChapters(matches);
 return <section className="section-space" aria-label="Season Book"><div className="section-title"><div><span className="eyebrow">{publicView?'Tournament collection':'Your Season Book'}</span><h2>The days<br/>you showed up.</h2></div><p>Every chapter comes from an official tournament. Singles and doubles keep their own record.</p></div><div className="book-page-grid">{chapters.map(c=><button type="button" className="book-page" key={c.id} onClick={()=>onMatch(c.matches[0])}><span className="eyebrow">Referee-confirmed · {c.kind}</span><span className="book-date">{new Date(c.date+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</span><h3>{c.name}</h3><p>{c.club}<br/>{c.record.wins} wins · {c.record.played-c.record.wins} losses · {c.record.finish}</p><span className="pill">Open the chapter</span></button>)}{!publicView&&<article className="book-page empty"><span className="eyebrow muted">Your next chapter</span><h3>Another day.<br/>Another story.</h3><p>Your next official tournament joins this book when results are recorded.</p><a className="secondary" {...studioLink(go,'events')}>Find an event</a></article>}</div>{chapters.length===0&&<p>No tournament results yet. Referee-scored results appear here after play.</p>}</section>;
}

export function StudioCollection({receipt,onShare}:{receipt?:PlayerReceipt;onShare:()=>void}){
 return <section className="section-space collection-layout" id="studio-original-card" aria-label="Original Tournament Receipt card">{receipt&&<div className="collectible-shell"><EmbeddedReceiptCard receipt={receipt}/></div>}<div className="book-copy"><span className="eyebrow">The card is yours. The book grows.</span><h2>A day worth<br/>keeping.</h2><p>{receipt?`${receipt.event}. Your original living player card, photo, type and tournament edition.`:'Your player card is built from the official results available on your public profile.'}</p><div className="actions"><button type="button" className="primary" onClick={onShare}>Save my Instagram Story</button>{receipt&&<a className="secondary" href={receipt.href}>Replay full Tournament Receipt</a>}</div><p className="privacy-statement">Save the image, then add it to Instagram Stories. Personal notes and practice are excluded.</p></div></section>;
}

export function StudioMatchDialog({match,children,onClose}:{match:OfficialMatch;children:ReactNode;onClose:()=>void}){
 const[dialog,setDialog]=useState<HTMLDialogElement|null>(null);
 useEffect(()=>{if(dialog&&!dialog.open)dialog.showModal();},[dialog]);
 return <dialog className="studio-match-dialog" ref={setDialog} onClose={onClose} aria-label={`Match v ${studioOpponent(match)}`}><div className="dialog-head"><div><span className="eyebrow">{match.tournament} · {studioStage(match)}</span><h2>v {studioOpponent(match)}</h2></div><button type="button" className="icon-button" aria-label="Close match" onClick={()=>dialog?.close()}>✕</button></div>{children}</dialog>;
}
