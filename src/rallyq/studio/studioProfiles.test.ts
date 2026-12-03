import {describe,expect,it,vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import {lookupDuprProfile,normalizeDuprId,searchStudioProfiles,studioProfileClaimPreview,validDuprId} from './studioProfiles';

describe('canonical Studio profiles',()=>{
 it('normalizes IDs consistently without accepting empty or malformed IDs',()=>{expect(normalizeDuprId(' abc123 ')).toBe('ABC123');expect(validDuprId(' abc123 ')).toBe(true);for(const s of ['','ab','abc/123','x'.repeat(21)])expect(validDuprId(s)).toBe(false);});
 it('looks up an existing identity without performing a claim',async()=>{const rpc=vi.fn().mockResolvedValue({data:{profile_id:'profile',name:'Aster Sample',public:true,claimed:false,can_claim:false},error:null});const client={rpc} as unknown as SupabaseClient;const p=await lookupDuprProfile(' abc123 ',client);expect(rpc).toHaveBeenCalledExactlyOnceWith('studio_dupr_profile',{p_dupr:'ABC123'});expect(p).toMatchObject({profileId:'profile',claimed:false,canClaim:false});});
 it('does not call the server for an invalid ID',async()=>{const rpc=vi.fn();expect(await lookupDuprProfile('?',{rpc} as unknown as SupabaseClient)).toBeNull();expect(rpc).not.toHaveBeenCalled();});
 it('returns a canonical directory entry and bounds the search',async()=>{const rpc=vi.fn().mockResolvedValue({data:[{profile_id:'profile',name:'Aster Sample',club:'Sample Club',claimed:true,mine:false}],error:null});expect(await searchStudioProfiles(' Aster ',{rpc} as unknown as SupabaseClient)).toEqual([{profileId:'profile',name:'Aster Sample',club:'Sample Club',claimed:true,mine:false}]);expect(rpc).toHaveBeenCalledWith('studio_search_profiles',{p_query:'Aster',p_limit:100});});
 it('keeps failed ownership verification on the claim screen',async()=>{const rpc=vi.fn().mockResolvedValue({data:{error:'Verify the original entry email.'},error:null});expect(await studioProfileClaimPreview('profile',{rpc} as unknown as SupabaseClient)).toEqual({error:'Verify the original entry email.',mine:false});expect(rpc).toHaveBeenCalledExactlyOnceWith('studio_profile_claim_preview',{p_profile:'profile'});});
});
