import type {PublicEvent} from '../../club/backend';
import {serverBackend} from '../../club';
import {inLaunchCity} from '../../club/config';
import {friendlyDate,friendlyTime} from '../../club/dates';
import {useLoad} from '../../club/screens/common';
import {upcomingEvents} from '../home/home20';
import './upNextStrip.css';

/** How many upcoming events the Studio strip shows. */
export const UP_NEXT_COUNT=3;

/** The next open events, soonest first: not finished, not live, in the launch area. */
export function upNextEvents(events:PublicEvent[],now:Date=new Date(),count=UP_NEXT_COUNT):PublicEvent[]{
 return upcomingEvents(events.filter(e=>e.status!=='live'&&inLaunchCity(e.city)),now).slice(0,count) as PublicEvent[];
}

/** The strip's button: straight to entry when the event takes entries on RallyQ, else the event page. */
export function upNextAction(e:PublicEvent):{label:string;href:string}{
 const slug=encodeURIComponent(e.slug);
 if(e.registrationOpen)return{label:'Register',href:'#/event-enter/'+(e.divisions.length===1?slug+'~'+encodeURIComponent(e.divisions[0].id):slug)};
 return{label:'View event',href:'#/event/'+slug};
}

export function UpNextList({events}:{events:PublicEvent[]}){
 return <ol className="up-next-list">{events.map(e=>{const day=new Date(e.startDate+'T00:00:00'),a=upNextAction(e);return <li key={e.slug} className="up-next-card">
  <a className="up-next-main" href={'#/event/'+encodeURIComponent(e.slug)} aria-label={`${e.name}, ${friendlyDate(e.startDate)}, hosted by ${e.club}`}>
   <span className="up-next-date" aria-hidden="true"><small>{day.toLocaleDateString('en-IN',{month:'short'})}</small><strong>{day.getDate()}</strong></span>
   <span className="up-next-copy"><strong>{e.name}</strong><span>{e.club}</span><small>{[friendlyDate(e.startDate),friendlyTime(e.startTime),e.city].filter(Boolean).join(' · ')}</small></span>
  </a>
  <span className="up-next-foot">{e.registrationOpen&&<span className="up-next-state open">Entries open</span>}<a className={e.registrationOpen?'primary':'secondary'} href={a.href} aria-label={`${a.label}: ${e.name}`}>{a.label}</a></span>
 </li>;})}</ol>;
}

/** "Up next on RallyQ": the next two or three open events, on every Player Studio page. Hidden when nothing is coming up. */
export function UpNextStrip(){
 const state=useLoad(async()=>{const server=serverBackend();return server?await server.publicEvents().catch(()=>[]):[];},[]);
 const events=upNextEvents(state.data??[]);
 if(!events.length)return null;
 return <section className="section-space up-next" aria-labelledby="up-next-heading">
  <div className="up-next-head"><div><span className="eyebrow">Your next chapter</span><h2 id="up-next-heading">Up next on RallyQ</h2></div><a className="text-button" href="#/events">All events</a></div>
  <UpNextList events={events}/>
 </section>;
}
