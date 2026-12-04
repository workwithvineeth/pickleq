import {render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {PageVisitsAdmin} from './PageVisitsAdmin';
const{rpc}=vi.hoisted(()=>({rpc:vi.fn(async()=>({data:[{page:'central-open',opens:12,visitors:9,opens_today:4,last_open:null}],error:null}))}));
vi.mock('../../rallyq/private/backend',()=>({rallyStudioClient:()=>({rpc})}));
it('shows people and opens for the Central Open page',async()=>{
 render(<PageVisitsAdmin/>);
 expect(await screen.findByText(/Central Open page/)).toBeTruthy();
 expect(screen.getByText(/9 people · 12 opens · 4 today/)).toBeTruthy();
 expect(rpc).toHaveBeenCalledWith('admin_page_visit_stats');
});
