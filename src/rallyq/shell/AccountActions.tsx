import {useState} from 'react';
import type {Go} from '../../navigation';
import {eventsBackend} from '../../club';
import {accountLink,accountChanged,type Home} from '../useHome';
import './accountActions.css';

/** Shared visible account actions for public pages and signed-in workspaces. */
export function AccountActions({go,home,showDashboard=true}:{go:Go;home:Home;showDashboard?:boolean}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const account=accountLink(home);
 const leave=async()=>{
  if(busy)return;setBusy(true);setError('');
  try{await eventsBackend().signOut();accountChanged();location.hash='#/home';}
  catch{setError('Could not sign out. Try again.');}
  finally{setBusy(false);}
 };
 return <div className="rq-account-actions" aria-label="Account actions">
  {showDashboard&&<a className="rq-account-home" href={'#/'+account.route} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();go(account.route);}}>{account.label}</a>}
  {home.signedIn&&home.staff&&<a className="rq-account-home" href={account.route==='club-player-studio'?'#/club':'#/club-player-studio'} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();go(account.route==='club-player-studio'?'club':'club-player-studio');}}>{account.route==='club-player-studio'?'My clubs':'My Player Studio'}</a>}
  {home.signedIn&&<button type="button" className="rq-sign-out" disabled={busy} onClick={()=>void leave()}>{busy?'Signing out…':'Sign out'}</button>}
  {error&&<span className="rq-account-error" role="alert">{error}</span>}
 </div>;
}
