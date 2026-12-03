import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import type {ClubBackend} from '../backend';
import type {Registration} from '../types';
import {AcceptedStudioClaims} from './AcceptedStudioClaims';
it('prepares only the chosen person’s private token after an organiser asks',async()=>{
 const claimLink=vi.fn(async()=>({claimed:false as const,token:'private-token'}));
 const registration={status:'accepted',studioPlayerIds:['first-player','partner-player'],players:[{name:'Aster Sample'},{name:'Birch Sample'}]} as Registration;
 render(<AcceptedStudioClaims b={{claimLink} as unknown as ClubBackend} registration={registration}/>);
 expect(claimLink).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Private claim link for Birch Sample'}));
 expect((await screen.findByLabelText('Private claim link for Birch Sample') as HTMLInputElement).value).toContain('#/club-claim/private-token');
 expect(claimLink).toHaveBeenCalledExactlyOnceWith('partner-player');
 expect(screen.queryByLabelText('Private claim link for Aster Sample')).toBeNull();
});
