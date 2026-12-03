import published from '../../../public/receipts/central-november-open/players.json?raw';
import {RECEIPTS,receiptHref} from './receipts';

interface PublishedPlayer {playerId:string;name:string;slug:string}
const players:readonly PublishedPlayer[]=JSON.parse(published);
export interface PlayerReceipt {playerId:string;player:string;slug:string;event:string;club:string;date:string;href:string;cardHref:string}
/** Exact roster IDs tie the original event edition to a person; names alone never link an account. */
export function receiptsForPlayers(playerIds:readonly string[]):PlayerReceipt[]{
 const event=RECEIPTS.find(r=>r.slug==='central-november-open');if(!event)return[];
 const ids=new Set(playerIds);return players.filter(p=>ids.has(p.playerId)).map(p=>({playerId:p.playerId,player:p.name,slug:p.slug,event:event.name,club:event.club,date:event.date,
  href:receiptHref(event.slug,p.slug),cardHref:receiptHref(event.slug,undefined)+'?embed=card#'+encodeURIComponent(p.slug)}));
}
