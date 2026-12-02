import {useState} from 'react';

/** Keep the whole poster legible, including the fee, date and small print. */
export function EventPoster({src,name}:{src:string;name:string}){
 const[broken,setBroken]=useState(false);
 const web=/^https?:\/\//i.test(src),sample=/^data:image\//i.test(src);
 if(broken||(!web&&!sample))return null;
 const image=<img src={src} alt={'Poster for '+name} decoding="async" onError={()=>setBroken(true)} style={{display:'block',width:'100%',height:'auto',objectFit:'contain',borderRadius:16}}/>;
 return <figure style={{margin:'0 auto',width:'100%',maxWidth:520}}>
  {web?<a href={src} target="_blank" rel="noopener noreferrer" aria-label={'Open full poster for '+name} style={{display:'block'}}>{image}</a>:image}
  {web&&<figcaption className="mut" style={{fontSize:14,textAlign:'center',marginTop:8}}>Tap the poster to open it full size.</figcaption>}
 </figure>;
}
