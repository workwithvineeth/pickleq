import {rallyStudioClient} from '../../rallyq/private/backend';
import {useLoad} from './common';

export interface PageVisitRow{page:string;opens:number;visitors:number;opens_today:number;last_open:string|null}
const LABEL:Record<string,string>={'central-open':'Central Open page (rallyq.in/central-open)',studio:'Player Studios (all public profiles)'};

/** RallyQ admins: how many people opened the shared pages. Anonymous counts only. */
export function PageVisitsAdmin(){
 const state=useLoad(async()=>{const{data,error}=await rallyStudioClient().rpc('admin_page_visit_stats');if(error)throw new Error(error.message);return(Array.isArray(data)?data:[]) as PageVisitRow[];},[]);
 const list=state.data??[];
 return <section className="card section" aria-label="Page visits">
  <div><h2>Page visits</h2><p className="small muted">People who opened your shared pages. One browser counts once per 30 minutes. No names are kept.</p></div>
  {state.loading&&!state.data&&<p role="status">Loading page visits…</p>}{state.error&&<p role="alert">{state.error}</p>}
  {state.data&&!list.length&&<p>No visits counted yet.</p>}
  <div className="list">{list.map(r=><div key={r.page}><b>{LABEL[r.page]??r.page}</b><p className="small" style={{margin:0}}>{r.visitors} people · {r.opens} opens · {r.opens_today} today{r.last_open?` · last ${new Date(r.last_open).toLocaleString()}`:''}</p></div>)}</div>
  <button type="button" className="btn btn-outline" onClick={()=>state.reload()}>Refresh counts</button>
 </section>;
}
