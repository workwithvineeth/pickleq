import {act,renderHook} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {accountChanged,useHome} from './useHome';
const{user,clubs}=vi.hoisted(()=>({user:vi.fn(),clubs:vi.fn()}));
vi.mock('../club/index',()=>{const b={currentUser:user,myClubs:clubs,isPlatformAdmin:async()=>false};return{eventsBackend:()=>b,serverBackend:()=>b}});
it('discards a pending signed-in header load after sign out',async()=>{
 let finish!:(v:unknown[])=>void;
 user.mockResolvedValue({id:'owner',email:'owner@example.test'});clubs.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockResolvedValue([]);
 const hook=renderHook(()=>useHome());await act(async()=>{});
 user.mockResolvedValue(null);await act(async()=>{accountChanged()});expect(hook.result.current.signedIn).toBe(false);
 await act(async()=>{finish([{role:'owner'}])});expect(hook.result.current).toEqual({signedIn:false,route:'home',staff:false});
});
