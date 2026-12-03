import {act,fireEvent,render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {AccountActions} from './AccountActions';
const{signOut}=vi.hoisted(()=>({signOut:vi.fn()}));
vi.mock('../../club',()=>({eventsBackend:()=>({signOut})}));
it('reports failed sign out without pretending it completed',async()=>{
 signOut.mockRejectedValue(new Error('Offline'));location.hash='#/events';
 render(<AccountActions go={vi.fn()} home={{signedIn:true,staff:false,route:'club-player-studio'}}/>);
 fireEvent.click(screen.getByRole('button',{name:'Sign out'}));await act(async()=>{});
 expect(screen.getByRole('alert')).toHaveTextContent('Could not sign out. Try again.');expect(location.hash).toBe('#/events');expect(screen.getByRole('button',{name:'Sign out'})).toBeEnabled();
});
