import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {PublicEntryName} from './PublicEntryName';
import type {PublicTournament} from '../../club/backend';
it('never guesses a player identity when an old feed has only names',()=>{
 render(<PublicEntryName tournament={{entries:[{id:'entry',names:['Aster Player']}] } as unknown as PublicTournament} entryId="entry"/>);
 expect(screen.getByText('Aster Player')).toBeInTheDocument();expect(screen.queryByRole('link')).toBeNull();
});
it('leaves Ctrl-click to the browser',()=>{
 const go=vi.fn(),id='10000000-0000-4000-8000-000000000001';render(<PublicEntryName tournament={{entries:[{id:'entry',names:['Aster Player'],playerIds:[id]}]} as unknown as PublicTournament} entryId="entry" go={go}/>);
 fireEvent.click(screen.getByRole('link'),{ctrlKey:true});expect(go).not.toHaveBeenCalled();
});
