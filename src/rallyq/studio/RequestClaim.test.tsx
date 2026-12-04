import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import {canRequestClaim,RequestClaim} from './RequestClaim';
const{rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../private/backend',()=>({rallyStudioClient:()=>({rpc})}));
beforeEach(()=>{rpc.mockReset();rpc.mockImplementation(async(name)=>({data:name==='studio_my_claim_requests'?[]:{ok:true,pending:true},error:null}));});
it('offers a request only when the profile can still be claimed',()=>{
 expect(canRequestClaim('Use the email on your existing tournament entry, or ask its organiser for your private claim link. A DUPR ID alone cannot verify ownership.')).toBe(true);
 expect(canRequestClaim('This Player Studio has already been claimed. If it is yours, sign in to that account.')).toBe(false);
 expect(canRequestClaim('This profile is unavailable.')).toBe(false);
});
it('sends a request without a DUPR ID and confirms it is waiting for RallyQ',async()=>{
 render(<RequestClaim profileId="profile"/>);
 fireEvent.change(await screen.findByLabelText('Your full name'),{target:{value:' D.  Nithin '}});
 fireEvent.change(screen.getByLabelText('How we can confirm it’s you'),{target:{value:'PBC Wednesday group'}});
 fireEvent.click(screen.getByRole('button',{name:'Send request'}));
 await waitFor(()=>expect(rpc).toHaveBeenCalledWith('studio_request_claim',{p_profile:'profile',p_name:'D. Nithin',p_dupr:null,p_note:'PBC Wednesday group'}));
 expect(await screen.findByText('Request sent')).toBeTruthy();
});
it('rejects a malformed DUPR ID before sending',async()=>{
 render(<RequestClaim profileId="profile" recordedName="Aster"/>);
 fireEvent.change(await screen.findByLabelText('Your DUPR ID'),{target:{value:'x'}});
 fireEvent.click(screen.getByRole('button',{name:'Send request'}));
 expect(screen.getByRole('alert').textContent).toMatch(/valid DUPR ID/);
 expect(rpc).not.toHaveBeenCalledWith('studio_request_claim',expect.anything());
});
