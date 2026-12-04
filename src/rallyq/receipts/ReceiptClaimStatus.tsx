import {useEffect} from 'react';
import {serverBackend} from '../../club';
import {accountChanged} from '../useHome';
import {loadPublicPlayer} from '../private/backend';

/** Same-origin receipt bridge. Only display flags and sign-out results cross
 * the frame boundary; the application retains its session and credentials. */
export function ReceiptClaimStatus({playerId}:{playerId?:string}){
 useEffect(()=>{
  if(window.parent===window)return;
  let active=true,signedIn=false,busy=false;
  const parent=window.parent,origin=location.origin,backend=serverBackend();
  const post=(message:Record<string,unknown>)=>{if(active)parent.postMessage(message,origin);};
  void backend?.currentUser().then(user=>{signedIn=!!user;post({type:'rallyq-receipt-account-status',signedIn});},()=>post({type:'rallyq-receipt-account-status',signedIn:false}));
  const onMessage=(event:MessageEvent)=>{
   const data=event.data;
   if(event.origin!==origin||event.source!==parent||data?.type!=='rallyq-receipt-sign-out'||typeof data.requestId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(data.requestId)||!signedIn||!backend||busy)return;
   busy=true;
   void backend.signOut().then(()=>{signedIn=false;post({type:'rallyq-receipt-sign-out-result',requestId:data.requestId,success:true});post({type:'rallyq-receipt-account-status',signedIn:false});accountChanged();},()=>post({type:'rallyq-receipt-sign-out-result',requestId:data.requestId,success:false})).finally(()=>{busy=false;});
  };
  window.addEventListener('message',onMessage);
  if(playerId&&playerId!=='account')void loadPublicPlayer(playerId).then(p=>{if(p)post({type:'rallyq-receipt-claim-status',playerId,profileId:p.profileId??p.playerId,mine:!!p.mine,claimed:!!p.claimed});},()=>undefined);
  return()=>{active=false;window.removeEventListener('message',onMessage);};
 },[playerId]);
 return null;
}
