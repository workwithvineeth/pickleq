import {render,screen,within} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import type {PublicEvent} from '../../club/backend';
const ev=(slug:string,startDate:string,more:Partial<PublicEvent>={}):PublicEvent=>({slug,name:'Cup '+slug,club:'Cedar Club',startDate,startTime:'08:00',city:'Hyderabad',status:'draft',listing:'run',entryMode:'registration',registrationOpen:false,results:false,drawn:false,divisions:[{id:'d1',name:'Open Doubles',kind:'doubles',rules:{},taken:0}],...more} as PublicEvent);
const{events}=vi.hoisted(()=>({events:{list:[] as unknown[]}}));
vi.mock('../../club',async()=>({...await vi.importActual('../../club'),serverBackend:()=>({publicEvents:async()=>events.list})}));
import {UpNextStrip,upNextAction,upNextEvents} from './UpNextStrip';

const now=new Date('2026-12-05T06:00:00');
it('picks the next three open events, soonest first, skipping done, live and out-of-area events',()=>{
 const list=[ev('d','2026-12-20'),ev('a','2026-12-06'),ev('done','2026-12-07',{status:'done'}),ev('live','2026-12-05',{status:'live'}),ev('far','2026-12-08',{city:'Mumbai'}),ev('b','2026-12-13'),ev('c','2026-12-14'),ev('old','2026-11-20')];
 expect(upNextEvents(list,now).map(e=>e.slug)).toEqual(['a','b','c']);
});
it('Register goes straight to entry when entries are open, else to the event page',()=>{
 expect(upNextAction(ev('a','2026-12-06',{registrationOpen:true}))).toEqual({label:'Register',href:'#/event-enter/a~d1'});
 expect(upNextAction(ev('a','2026-12-06',{registrationOpen:true,divisions:[]}))).toEqual({label:'Register',href:'#/event-enter/a'});
 expect(upNextAction(ev('a','2026-12-06'))).toEqual({label:'View event',href:'#/event/a'});
});
it('shows the strip with a Register button, and hides it when nothing is coming up',async()=>{
 events.list=[ev('xmas','2099-12-13',{name:'Christmas Clash',registrationOpen:true})];
 const {unmount}=render(<UpNextStrip/>);
 const strip=await screen.findByRole('region',{name:'Up next on RallyQ'});
 expect(within(strip).getByRole('link',{name:'Register: Christmas Clash'})).toHaveAttribute('href','#/event-enter/xmas~d1');
 expect(within(strip).getByRole('link',{name:'All events'})).toHaveAttribute('href','#/events');
 unmount();events.list=[];
 render(<UpNextStrip/>);
 await new Promise(r=>setTimeout(r,0));
 expect(screen.queryByRole('region',{name:'Up next on RallyQ'})).toBeNull();
});
