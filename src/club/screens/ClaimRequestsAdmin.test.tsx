import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import {ClaimRequestsAdmin} from './ClaimRequestsAdmin';
const{rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../../rallyq/private/backend',()=>({rallyStudioClient:()=>({rpc})}));
const req={id:7,profile_id:'profile',profile_name:'Aster Player',profile_dupr:null,name:'Aster Player',dupr_id:null,note:'Partner is Bo',email:'aster@example.test',created_at:'2026-12-04T10:00:00Z',clubs:['PBC'],claimed:false,other_requests:1};
beforeEach(()=>{rpc.mockReset();rpc.mockImplementation(async(name)=>({data:name==='studio_admin_claim_requests'?[req]:{ok:true},error:null}));});
it('lists requests, warns about competing requests and needs a reason before approving',async()=>{
 render(<ClaimRequestsAdmin/>);
 expect(await screen.findByText(/Partner is Bo/)).toBeTruthy();
 expect(screen.getByText(/1 other account has also asked/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Approve claim'}));
 expect(screen.getByRole('alert').textContent).toMatch(/for the audit log/);
 expect(rpc).not.toHaveBeenCalledWith('studio_admin_decide_claim',expect.anything());
 fireEvent.change(screen.getByLabelText('How you checked Aster Player'),{target:{value:'Checked on WhatsApp'}});
 fireEvent.click(screen.getByRole('button',{name:'Approve claim'}));
 await waitFor(()=>expect(rpc).toHaveBeenCalledWith('studio_admin_decide_claim',{p_request:7,p_approve:true,p_reason:'Checked on WhatsApp'}));
});
