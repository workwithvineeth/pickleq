import {Fragment} from 'react';
import type {Go} from '../../navigation';
import type {PublicTournament} from '../../club/backend';
import {rememberProfileOrigin} from './claimContext';
import './publicPlayerLinks.css';

/** IDs come from the published entry, never from matching a displayed name. */
export function PublicEntryName({tournament,entryId,go}:{tournament:PublicTournament;entryId?:string;go?:Go}){
 const entry=tournament.entries.find(e=>e.id===entryId);
 if(!entry)return <>To be decided</>;
 return <span className="rq-public-player-names">{entry.names.map((name,i)=>{const id=entry.playerIds?.[i];return <Fragment key={id??i}>{i>0&&<span className="rq-partner-separator" aria-hidden="true"> / </span>}{id&&/^[0-9a-f-]{36}$/i.test(id)?<a href={'#/public-player/'+encodeURIComponent(id)} onClick={e=>{rememberProfileOrigin(id,location.hash,'Back to '+tournament.name);if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;if(go){e.preventDefault();go('public-player',id);}}}>{name}</a>:<span>{name}</span>}</Fragment>})}</span>;
}
