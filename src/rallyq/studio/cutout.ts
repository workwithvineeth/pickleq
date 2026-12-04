/** Studio cutout: removes the photo's background on the phone (MediaPipe selfie model, self-hosted under /segment/)
 * and places the player on the Studio's court-green backdrop, like the hand-made hero cutouts. No photo leaves the phone
 * for this step. Any failure returns null and the caller keeps the normal photo. */
type Segmenter={segment(img:CanvasImageSource):{confidenceMasks?:{width:number;height:number;getAsFloat32Array():Float32Array;close?():void}[]}};
let loading:Promise<Segmenter|null>|null=null;

export function loadSegmenter(base=import.meta.env.BASE_URL):Promise<Segmenter|null>{
 loading??=(async()=>{try{
  const {ImageSegmenter}=await import('@mediapipe/tasks-vision');
  const root=new URL(base+'segment/',location.href).href;
  const fs={wasmLoaderPath:root+'wasm/vision_wasm_internal.js',wasmBinaryPath:root+'wasm/vision_wasm_internal.wasm'};
  return await ImageSegmenter.createFromOptions(fs,{baseOptions:{modelAssetPath:root+'selfie_segmenter.tflite',delegate:'CPU'},runningMode:'IMAGE',outputConfidenceMasks:true,outputCategoryMask:false}) as unknown as Segmenter;
 }catch{loading=null;return null;}})();
 return loading;
}

/** Turns model confidence (0..1) into a soft alpha edge: below lo is background, above hi is the player. */
export function maskAlpha(conf:Float32Array,lo=.35,hi=.65):Uint8ClampedArray{
 const out=new Uint8ClampedArray(conf.length*4);
 for(let i=0;i<conf.length;i++)out[i*4+3]=Math.round(Math.max(0,Math.min(1,(conf[i]-lo)/(hi-lo)))*255);
 return out;
}

/** Share of the frame the model calls "player". Too little means it missed the person: keep the normal photo. */
export function personShare(conf:Float32Array):number{let n=0;for(let i=0;i<conf.length;i++)if(conf[i]>.5)n++;return conf.length?n/conf.length:0;}

/** Draws the cut-out player onto ctx: over the Studio backdrop for the preview, or on transparent for the saved cutout (already holding the cropped, graded photo). */
export async function studioCutout(ctx:CanvasRenderingContext2D,w:number,h:number,alive:()=>boolean=()=>true,backdrop=true):Promise<boolean>{
 const seg=await loadSegmenter();if(!seg||!alive())return false;
 try{
  const src=document.createElement('canvas');src.width=w;src.height=h;src.getContext('2d')!.drawImage(ctx.canvas,0,0);
  const r=seg.segment(src);const m=r.confidenceMasks?.[0];if(!m)return false;
  const conf=m.getAsFloat32Array();const share=personShare(conf);
  if(share<.04){r.confidenceMasks?.forEach(x=>x.close?.());return false;}
  const mc=document.createElement('canvas');mc.width=m.width;mc.height=m.height;
  const mx=mc.getContext('2d')!,md=mx.createImageData(m.width,m.height);md.data.set(maskAlpha(conf));mx.putImageData(md,0,0);
  r.confidenceMasks?.forEach(x=>x.close?.());
  const px=src.getContext('2d')!;px.globalCompositeOperation='destination-in';px.filter='blur(2px)';px.drawImage(mc,0,0,w,h);
  if(!backdrop){ctx.clearRect(0,0,w,h);ctx.drawImage(src,0,0);return true;}
  const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#133022');g.addColorStop(1,'#06140D');
  ctx.save();ctx.globalCompositeOperation='source-over';ctx.filter='none';ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  const glow=ctx.createRadialGradient(w*.5,h*.42,0,w*.5,h*.42,w*.7);glow.addColorStop(0,'rgba(217,242,74,.10)');glow.addColorStop(1,'rgba(217,242,74,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
  ctx.drawImage(src,0,0);ctx.restore();return true;
 }catch{return false;}
}
