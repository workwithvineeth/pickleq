import type {PublicEvent} from '../../club/backend';
import {friendlyDate,friendlyTime} from '../../club/dates';
import {entryFeeLine} from '../event/fee';
import './homeStudioPreview.css';

/** The next published event, without replacing the live homepage's hero. */
export function NextEvent({event,of}:{event:PublicEvent;of?:{n:number;total:number}}){
 const day=new Date(event.startDate+'T00:00:00');
 return <a className="home-next-event" href={'#/event/'+encodeURIComponent(event.slug)} aria-label={'Next event: '+event.name+(of?`, ${of.n} of ${of.total}`:'')}>
  <span className="home-next-date"><small>{day.toLocaleDateString('en-IN',{month:'short'})}</small><strong>{day.getDate()}</strong></span>
  <span className="home-next-copy"><span className="cap">Next on court{of?<span className="home-next-of"> · {of.n} of {of.total}</span>:null}</span><strong>{event.name}</strong><span>Hosted by {event.club}</span><small>{[friendlyDate(event.startDate),friendlyTime(event.startTime),event.venue||event.city].filter(Boolean).join(' · ')}</small>{entryFeeLine(event.divisions)&&<small>{entryFeeLine(event.divisions)}</small>}<span className="home-next-open">View event details</span></span>
 </a>;
}
