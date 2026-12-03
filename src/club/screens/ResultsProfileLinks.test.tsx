import {fireEvent,render,screen,within} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {Results} from './Tournament';
import type {PublicTournament} from '../backend';
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000004'];
const event:PublicTournament={name:'PBC Fixture Open',club:'PBC',status:'done',startDate:'2026-11-28',startTime:'16:00',slotMinutes:20,divisions:[{id:'d',name:'Open Doubles',kind:'doubles',pools:1,advance:2,format:{pointsTo:11,bestOf:1,scoring:'rally'},koFormat:{pointsTo:11,bestOf:1,scoring:'rally'}}],entries:[{id:'a',divisionId:'d',pool:1,playerIds:ids.slice(0,2),names:['Aster Player','Robin Partner']},{id:'b',divisionId:'d',pool:1,playerIds:ids.slice(2),names:['Aster Player','Jamie Partner']}],matches:[{id:'m',divisionId:'d',stage:'pool',pool:1,entryA:'a',entryB:'b',court:1,slot:0,status:'done',winner:'A',games:[{a:11,b:8,points:''}]}]};
vi.mock('./usePublicScores',()=>({usePublicScores:()=>({data:event,loading:false,error:null,live:false})}));
vi.mock('../index',()=>({backend:()=>null,serverBackend:()=>null,eventsBackend:()=>({currentUser:async()=>null}),publicSourcesFor:async()=>[],rememberReturn:vi.fn()}));
it('links both doubles partners by exact ID in pool standings and match results, preserving event context',async()=>{
 location.hash='#/results/pbc';sessionStorage.clear();const go=vi.fn();render(<Results slug="pbc" go={go}/>);
 const pools=await screen.findByRole('region',{name:'Pools'});const names=within(pools).getAllByRole('link',{name:'Aster Player'});
 expect(names.map(a=>a.getAttribute('href'))).toEqual(['#/public-player/'+ids[0],'#/public-player/'+ids[2]]);
 fireEvent.click(names[0]);expect(go).toHaveBeenCalledWith('public-player',ids[0]);expect(JSON.parse(sessionStorage.getItem('rq-profile-origin')!)).toMatchObject({playerId:ids[0],href:'#/results/pbc'});
 fireEvent.click(screen.getByRole('button',{name:'Matches'}));const second=screen.getByRole('link',{name:'Robin Partner'});expect(second).toHaveAttribute('href','#/public-player/'+ids[1]);
});
