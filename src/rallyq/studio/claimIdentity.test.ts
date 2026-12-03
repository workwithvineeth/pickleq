import {expect,it} from 'vitest';
import {claimIdentityProblem,normalizeClaimDupr} from './claimIdentity';
it('requires both entered details and only normalizes name case/spacing',()=>{
 expect(claimIdentityProblem({name:'',duprId:'ABC123'},'Aster Player')).toMatch(/name/);
 expect(claimIdentityProblem({name:'Aster Player',duprId:''},'Aster Player')).toMatch(/DUPR ID/);
 expect(claimIdentityProblem({name:'Aster Other',duprId:'ABC123'},'Aster Player')).toMatch(/does not match/);
 expect(claimIdentityProblem({name:' aster   PLAYER ',duprId:'abc123'},'Aster Player')).toBeNull();
 expect(normalizeClaimDupr(' ab c123 ')).toBe('ABC123');
});
