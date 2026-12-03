import {useEffect} from 'react';
import {loadPublicPlayer} from '../private/backend';

/** Same-origin receipt bridge: reports only public identity and current-owner flags, never credentials. */
export function ReceiptClaimStatus({playerId}:{playerId?:string}){
 useEffect(()=>{let active=true;if(!playerId||window.parent===window)return;void loadPublicPlayer(playerId).then(p=>{if(active&&p)window.parent.postMessage({type:'rallyq-receipt-claim-status',playerId,profileId:p.profileId??p.playerId,mine:!!p.mine,claimed:!!p.claimed},location.origin);},()=>undefined);return()=>{active=false};},[playerId]);
 return null;
}
