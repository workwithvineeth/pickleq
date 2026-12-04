import {expect,it} from 'vitest';
import source from './StudioDashboard.tsx?raw';
it('shows the Season Book once on the private home page (the quick button jumps to it)',()=>{
 const home=source.split('\n').find(l=>l.includes("current==='home'"))??'';
 expect(home.match(/<StudioSeasonBook\b/g)?.length).toBe(1);
 expect(home).toContain('href="#studio-season-book"');
 expect(home).toContain('id="studio-season-book"');
});
