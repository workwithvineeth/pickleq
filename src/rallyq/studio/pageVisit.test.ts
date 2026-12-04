import {describe,expect,it} from 'vitest';
import {visitorId} from './pageVisit';
describe('visitorId',()=>{it('makes one random id per browser and reuses it',()=>{const m=new Map<string,string>();const s={getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)}};const a=visitorId(s);expect(a).toMatch(/^[A-Za-z0-9-]{8,64}$/);expect(visitorId(s)).toBe(a);});});
