import {useEffect,useRef,useState} from 'react';
import {Themed} from './EventExtras';

/** Keep the deployment's base path, but never share session/query information. */
export function eventShareLink(slug:string,pageUrl:string,instagram=false){
 const url=new URL('.',pageUrl);
 url.hash='/event/'+encodeURIComponent(slug);
 if(instagram){url.searchParams.set('utm_source','instagram');url.searchParams.set('utm_medium','paid_social');url.searchParams.set('utm_campaign','event_'+slug);}
 return url.href;
}

export function EventShare({slug,name,onClose}:{slug:string;name:string;onClose:()=>void}){
 const box=useRef<HTMLDivElement>(null),[notice,setNotice]=useState('');
 const link=eventShareLink(slug,window.location.href),adLink=eventShareLink(slug,window.location.href,true);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  box.current?.querySelector<HTMLElement>('button')?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();onClose();}
   if(e.key==='Tab'){
    const nodes=box.current?.querySelectorAll<HTMLElement>('button,a[href],input');
    if(!nodes?.length)return;
    const first=nodes[0],last=nodes[nodes.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
   }
  };
  window.addEventListener('keydown',key);
  return()=>{window.removeEventListener('keydown',key);previous?.focus();};
 },[onClose]);
 async function copy(value:string,label:string){
  try{await navigator.clipboard.writeText(value);setNotice(label+' copied.');}
  catch{setNotice('Copy is unavailable here. Select and copy the link below.');}
 }
 return <Themed className="rq-sheet-wrap"><div className="rq-sheet-back" onClick={onClose}/><div ref={box} className="rq-sheet" role="dialog" aria-modal="true" aria-labelledby="event-share-title">
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}><b id="event-share-title" style={{fontSize:20}}>Share event</b><button type="button" className="btn ghost" onClick={onClose}>Close</button></div>
  <p style={{margin:0,overflowWrap:'anywhere'}}>{name}</p>
  <a className="btn" href={'https://wa.me/?text='+encodeURIComponent(name+'\nView event details and entry options:\n'+link)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
  <button type="button" className="btn ghost" onClick={()=>void copy(link,'Event link')}>Copy event link</button>
  <label className="fld"><span className="lbl">Event link</span><input className="inp" readOnly value={link} onFocus={e=>e.currentTarget.select()}/></label>
  <button type="button" className="btn ghost" onClick={()=>void copy(adLink,'Instagram ad link')}>Copy Instagram ad link</button>
  <label className="fld"><span className="lbl">Instagram ad destination</span><input className="inp" readOnly value={adLink} onFocus={e=>e.currentTarget.select()}/></label>
  <p className="mut" style={{margin:0,fontSize:14}}>Paste this destination into your Instagram ad’s website link.</p>
  <p role="status" aria-live="polite" style={{margin:0}}>{notice}</p>
 </div></Themed>;
}
