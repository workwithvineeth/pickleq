import {expect,it,vi} from 'vitest';
const {client,backend}=vi.hoisted(()=>{const client={auth:{getSession:vi.fn()}};return{client,backend:vi.fn(()=>({studioClient:()=>client}))};});
vi.mock('../../club',()=>({serverBackend:backend}));
import {rallyStudioClient} from './backend';
it('reuses the application auth client for Studio instead of competing for its storage lock',()=>{expect(rallyStudioClient()).toBe(client);expect(rallyStudioClient()).toBe(client);expect(backend).toHaveBeenCalledTimes(2);});
