import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
const {backend}=vi.hoisted(()=>({backend:{isPlatformAdmin:vi.fn(async()=>true),adminClubs:vi.fn(async()=>[]),adminTournaments:vi.fn(async()=>[]),signOut:vi.fn(async()=>{})}}));
vi.mock('../../club/index',()=>({eventsBackend:()=>backend}));
vi.mock('../useHome',async()=>({...await vi.importActual('../useHome'),useHome:()=>({signedIn:true,route:'admin',staff:true})}));
import {RallyAdmin} from './RallyAdmin';
it('keeps the admin dashboard and Player Studio reachable and signs out from the main admin page',async()=>{
 const go=vi.fn();render(<RallyAdmin go={go}/>);
 expect(await screen.findByRole('heading',{name:'Clubs on RallyQ'})).toBeInTheDocument();
 const header=within(screen.getByRole('banner',{name:'Admin account navigation'}));
 fireEvent.click(header.getByRole('link',{name:'My Player Studio'}));expect(go).toHaveBeenCalledWith('club-player-studio');
 fireEvent.click(header.getByRole('link',{name:'RallyQ: Admin dashboard'}));expect(go).toHaveBeenCalledWith('admin');
 fireEvent.click(header.getByRole('button',{name:'Sign out'}));
 await waitFor(()=>expect(backend.signOut).toHaveBeenCalledTimes(1));
 await waitFor(()=>expect(location.hash).toBe('#/home'));
});
