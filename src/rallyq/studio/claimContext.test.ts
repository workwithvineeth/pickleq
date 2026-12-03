import {beforeEach,expect,it} from 'vitest';
import {profileOrigin,rememberProfileOrigin} from './claimContext';
const id='10000000-0000-4000-8000-000000000001';
beforeEach(()=>sessionStorage.clear());
it('retains results and receipt context for only the selected identity',()=>{
 for(const href of ['#/results/demo','/rallyq-staging/receipts/central-november-open/#player','/receipts/central-november-open/index.html#player']){
  rememberProfileOrigin(id,href,'Back to event');expect(profileOrigin([id])).toEqual({playerId:id,href,label:'Back to event'});expect(profileOrigin(['other'])).toBeNull();
 }
});
it('does not accept external destinations, claim tokens or unsafe receipt query strings',()=>{
 for(const href of ['https://example.com','#/club-claim/private-token','/receipts/event/?token=secret#player']){rememberProfileOrigin(id,href);expect(profileOrigin([id])).toBeNull();}
});
