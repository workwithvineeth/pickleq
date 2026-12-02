import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {EventShare,eventShareLink} from './EventShare';

afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('event sharing',()=>{
 it('shares the public event, removing queries and private routes, and retains staging paths',()=>{
  expect(eventShareLink('cup','https://rallyq.in/?token=private#/admin')).toBe('https://rallyq.in/#/event/cup');
  expect(eventShareLink('cup','https://host.test/staging/?email=private#/event/cup')).toBe('https://host.test/staging/#/event/cup');
 });
 it('puts Instagram campaign parameters before the event fragment',()=>{
  const url=new URL(eventShareLink('cup','https://rallyq.in/#/event/cup',true));
  expect(url.searchParams.get('utm_source')).toBe('instagram');
  expect(url.searchParams.get('utm_medium')).toBe('paid_social');
  expect(url.searchParams.get('utm_campaign')).toBe('event_cup');
  expect(url.hash).toBe('#/event/cup');
 });
 it('opens a WhatsApp composer with the event name and public link',()=>{
  render(<EventShare slug="cup" name="Sunday & Friends Cup" onClose={()=>{}}/>);
  const url=new URL(screen.getByRole('link',{name:'Share on WhatsApp'}).getAttribute('href')!);
  expect(url.origin).toBe('https://wa.me');
  expect(url.searchParams.get('text')).toBe('Sunday & Friends Cup\nView event details and entry options:\n'+eventShareLink('cup',window.location.href));
 });
 it('copies the selected link and only confirms after clipboard success',async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator',{clipboard:{writeText}});
  render(<EventShare slug="cup" name="Sunday Cup" onClose={()=>{}}/>);
  fireEvent.click(screen.getByRole('button',{name:'Copy Instagram ad link'}));
  await waitFor(()=>expect(screen.getByRole('status').textContent).toBe('Instagram ad link copied.'));
  expect(writeText).toHaveBeenCalledWith(eventShareLink('cup',window.location.href,true));
 });
 it('leaves selectable links when the clipboard is blocked',async()=>{
  vi.stubGlobal('navigator',{clipboard:{writeText:vi.fn().mockRejectedValue(new Error('denied'))}});
  render(<EventShare slug="cup" name="Sunday Cup" onClose={()=>{}}/>);
  fireEvent.click(screen.getByRole('button',{name:'Copy event link'}));
  await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('Select and copy'));
  expect(screen.getByLabelText('Event link').getAttribute('value')).toBe(eventShareLink('cup',window.location.href));
 });
 it('keeps keyboard focus in the dialog, closes on Escape, and restores the opener',()=>{
  const opener=document.createElement('button');document.body.append(opener);opener.focus();
  const close=vi.fn();const {unmount}=render(<EventShare slug="cup" name="Sunday Cup" onClose={close}/>);
  const first=screen.getByRole('button',{name:'Close'}),last=screen.getByLabelText('Instagram ad destination');
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(window,{key:'Tab',shiftKey:true});expect(document.activeElement).toBe(last);
  fireEvent.keyDown(window,{key:'Tab'});expect(document.activeElement).toBe(first);
  fireEvent.keyDown(window,{key:'Escape'});expect(close).toHaveBeenCalledOnce();
  unmount();expect(document.activeElement).toBe(opener);opener.remove();
 });
});
