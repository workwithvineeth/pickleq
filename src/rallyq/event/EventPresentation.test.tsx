import {fireEvent,render,screen} from '@testing-library/react';
import {describe,expect,it,vi} from 'vitest';
import type {PublicEvent} from '../../club/backend';
import {PrototypeScreen} from '../PrototypeScreen';
import {eventSource,eventValues} from './RallyEvent';
import {EventPoster} from './EventPoster';

const event:PublicEvent={slug:'cup',name:'Sunday Cup',club:'Banyan',startDate:'2026-12-05',startTime:'17:00',status:'draft',listing:'run',entryMode:'registration',results:false,drawn:false,registrationOpen:true,posterUrl:'https://images.example.test/cup.jpg',divisions:[{id:'d',name:'Open Doubles',kind:'doubles',rules:{fee:1400,cap:24},taken:4}]};
function page(e:PublicEvent,act=vi.fn()){
 return render(<PrototypeScreen name="Event" source={eventSource} go={vi.fn()} values={{...eventValues(e,undefined,undefined,'Entries',()=>{},act),share:vi.fn()}}/>);
}
describe('public event presentation',()=>{
 it('opens finished-event results through a real navigable address',()=>{
  page({...event,status:'done',results:true,registrationOpen:false});
  expect(screen.getByRole('link',{name:'See the results'})).toHaveAttribute('href','#/results/cup');
 });
 it('shows the complete uploaded poster before the tabs, without a spots-filled card',()=>{
  const act=vi.fn();page(event,act);
  const poster=screen.getByRole('img',{name:'Poster for Sunday Cup'});
  expect(poster).toHaveAttribute('src',event.posterUrl);
  expect(poster).toHaveStyle({height:'auto',objectFit:'contain'});
  expect(screen.getByRole('link',{name:'Open full poster for Sunday Cup'})).toHaveAttribute('href',event.posterUrl);
  expect(poster.compareDocumentPosition(screen.getByRole('tablist'))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText(/Spots filled/i)).toBeNull();
  expect(screen.getByText('₹1,400 per team')).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button',{name:'Enter the event'})[0]);
  expect(act).toHaveBeenCalledWith('enter');
  expect(screen.getByRole('button',{name:'Share event'})).toBeInTheDocument();
 });
 it('keeps events without a poster usable without an empty poster frame',()=>{
  page({...event,posterUrl:undefined,listing:'listed',registrationOpen:false});
  expect(screen.queryByRole('img',{name:/Poster for/})).toBeNull();
  expect(screen.queryByText(/Tap the poster/)).toBeNull();
  expect(screen.queryByText(/Spots filled/i)).toBeNull();
  expect(screen.getByRole('heading',{name:'Sunday Cup'})).toBeInTheDocument();
 });
 it('hides a broken poster and its open link',()=>{
  render(<EventPoster src={event.posterUrl!} name={event.name}/>);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.queryByRole('img')).toBeNull();expect(screen.queryByRole('link')).toBeNull();
 });
 it('does not turn unsafe poster URLs into links',()=>{
  render(<EventPoster src="javascript:alert(1)" name="Sunday Cup"/>);
  expect(screen.queryByRole('img')).toBeNull();expect(screen.queryByRole('link')).toBeNull();
 });
});
