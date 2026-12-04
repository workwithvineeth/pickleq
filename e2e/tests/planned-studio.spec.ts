import {expect,test} from '@playwright/test';

const PLAYER='44444444-4444-4444-8444-444444444444';
test('the planned public Studio separates private work, replays real points and uses an empty Court Day background',async({page})=>{
 const match={id:'sample-match',tournament_id:'sample-event',tournament:'Cedar Open',club:'Cedar Club',kind:'singles',stage:'pool',played_on:'2026-11-28',format:{pointsTo:3,bestOf:1,scoring:'rally'},games:[{a:3,b:1,points:'ABAA'}],winner:'A',my_side:'A',me:PLAYER,side_a:[{id:PLAYER,name:'Aster Sample'}],side_b:[{id:'55555555-5555-4555-8555-555555555555',name:'Rowan Sample'}]};
 const privateReads:string[]=[];
 await page.route('https://*.supabase.co/**',route=>{const path=new URL(route.request().url()).pathname.split('/').at(-1);if(['practice_sessions','player_reflections','player_goals'].includes(path??''))privateReads.push(path!);let json:unknown=[];if(path==='rallyq_public_player')json={player_id:PLAYER,profile_id:PLAYER,name:'Aster Sample',club:'Cedar Club',dupr_singles:3.25,official:[match],shared:{coach_notes:['Private note must remain absent']},claimed:true,mine:false};if(path==='user')json=null;return route.fulfill({json});});
 await page.goto('#/public-player/'+PLAYER);
 await expect(page.getByRole('heading',{name:'Aster Sample',exact:true})).toBeVisible();
 const nav=page.getByRole('navigation',{name:'Player Studio',exact:true});
 for(const label of ['Profile','Results','Collection','Club'])await expect(nav.getByRole('link',{name:label,exact:true})).toBeVisible();
 await expect(nav.getByRole('link',{name:'Practice',exact:true})).toHaveCount(0);
 await expect(page.getByLabel('Your reflection')).toHaveCount(0);await expect(page.getByText('Private note must remain absent')).toHaveCount(0);
 await page.getByRole('button',{name:'Switch to day mode',exact:true}).click();
 await expect(page.locator('.studio-experience-screen>.rq')).toHaveClass(/day/);
 const scene=await page.locator('.studio-experience').evaluate(element=>getComputedStyle(element).backgroundImage);
 expect(scene).toContain('court-day.jpg');expect(scene).not.toContain('event-crowd');
 await page.getByLabel('Replay recorded match').press('Home');await page.getByLabel('Replay recorded match').press('ArrowRight');await expect(page.getByText(/Rally 1 of 4.*1–0/)).toBeVisible();
 // The event's matches sit in a collapsed list under the tournament record.
 await page.getByText(/^Explore all 1 matches$/).click();
 await page.getByRole('button',{name:/POOL · WON 3–1 v Rowan Sample/}).click();
 await expect(page.getByRole('dialog',{name:'Match v Rowan Sample'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Keep my private note'})).toHaveCount(0);
 await page.getByRole('button',{name:'Close match',exact:true}).click();
 for(const width of [320,390,1280]){await page.setViewportSize({width,height:900});for(const label of ['Profile','Results','Collection','Club']){await nav.getByRole('link',{name:label,exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}}
 expect(privateReads).toEqual([]);
});
