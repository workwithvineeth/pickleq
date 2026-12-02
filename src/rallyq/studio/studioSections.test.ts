import {describe,expect,it} from 'vitest';
import raw from '../prototypes/MyStudio.dc.html?raw';
import {studioFeatureSource,studioSection} from './studioSections';
describe('Studio navigation and retained forms',()=>{
 it('preserves useful old links inside the four main sections',()=>{for(const id of ['','home'])expect(studioSection(id)).toBe('home');for(const id of ['events','matches','stats','events.match'])expect(studioSection(id)).toBe('events');for(const id of ['practice','log','log.match','train','coach','diary','goals'])expect(studioSection(id)).toBe('practice');expect(studioSection('club')).toBe('club');expect(studioSection('privacy')).toBe('sharing');});
 it('retains nested practice form conditions without copying the other feature tabs',()=>{const panel=studioFeatureSource(raw,'Log');expect(panel).toContain('{{isGames}}');expect(panel).toContain('{{isQuick}}');expect(panel).toContain('{{saveLog}}');expect(panel).not.toContain('{{is.Compare}}');expect(panel).not.toContain('Studio features');});
});
