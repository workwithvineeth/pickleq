import {useEffect,useRef,useState} from 'react';
import type {PlayerReceipt} from './playerReceipts';

/** Same-origin frame preserves the exact original card styles, fonts, motion and Story exporter. */
export function EmbeddedReceiptCard({receipt}:{receipt:PlayerReceipt}){
 const frame=useRef<HTMLIFrameElement>(null);const[height,setHeight]=useState(900);
 useEffect(()=>{const onMessage=(event:MessageEvent)=>{if(event.source!==frame.current?.contentWindow||event.origin!==location.origin)return;const data=event.data;if(data?.type==='rallyq-receipt-height'&&data.player===receipt.slug&&Number.isFinite(data.height))setHeight(Math.max(400,Math.min(1600,data.height)));};window.addEventListener('message',onMessage);return()=>window.removeEventListener('message',onMessage);},[receipt.slug]);
 return <section className="studio-receipt-card" aria-label={`${receipt.player}'s original player card`}>
  <iframe ref={frame} title={`${receipt.player} · ${receipt.event} player card`} src={receipt.cardHref} style={{display:'block',width:'100%',height,border:0,borderRadius:24}} allow="web-share"/>
  <a className="tlink" href={receipt.href}>Open full Tournament Receipt</a>
 </section>;
}
