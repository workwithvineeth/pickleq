import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import {StudioIdentitiesAdmin} from './StudioIdentitiesAdmin';
const{rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../../rallyq/private/backend',()=>({rallyStudioClient:()=>({rpc})}));
const profile={profile_id:'profile',name:'Aster Player',dupr_id:'ABC123',anchor_roster_id:'roster',claimed:false,owner_count:0,email:'entry@example.test',has_email:true,clubs:[{id:'club',name:'PBC'}],roster_ids:['roster']};
beforeEach(()=>{rpc.mockReset();rpc.mockImplementation(async(name)=>({data:name==='studio_admin_profiles'?[profile]:{ok:true},error:null}));});
it('requires an audit reason and preserves the entry email unless correction is explicitly selected',async()=>{
 render(<StudioIdentitiesAdmin/>);fireEvent.click(await screen.findByRole('button',{name:'Review identity'}));
 fireEvent.click(screen.getByRole('button',{name:'Save correction'}));expect(screen.getByRole('alert')).toHaveTextContent('reason');expect(rpc).toHaveBeenCalledTimes(1);
 fireEvent.change(screen.getByLabelText('Correct player name'),{target:{value:' Aster  Player '}});fireEvent.change(screen.getByLabelText('Correct DUPR ID'),{target:{value:'abc123'}});
 fireEvent.change(screen.getByLabelText('Identity correction reason'),{target:{value:'Verified the original tournament entry'}});fireEvent.click(screen.getByRole('button',{name:'Save correction'}));
 await waitFor(()=>expect(rpc).toHaveBeenCalledWith('studio_admin_correct_identity',{p_profile:'profile',p_name:'Aster Player',p_dupr:'ABC123',p_email:null,p_reason:'Verified the original tournament entry'}));
});
it('does not undo a claim when the operator cancels the confirmation',async()=>{
 rpc.mockImplementation(async(name)=>({data:name==='studio_admin_profiles'?[{...profile,claimed:true,owner_count:1}]:{ok:true},error:null}));vi.spyOn(window,'confirm').mockReturnValue(false);
 render(<StudioIdentitiesAdmin/>);fireEvent.click(await screen.findByRole('button',{name:'Review identity'}));fireEvent.change(screen.getByLabelText('Identity correction reason'),{target:{value:'Review incorrect ownership'}});fireEvent.click(screen.getByRole('button',{name:'Undo incorrect claim'}));expect(rpc).not.toHaveBeenCalledWith('studio_admin_unclaim',expect.anything());
});
