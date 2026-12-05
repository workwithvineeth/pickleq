import {expect,test} from '@playwright/test';

// "Up next on RallyQ": every Player Studio page lists the next open events, with Register when entries are open.
const event=(slug:string,name:string,startDate:string,registrationOpen:boolean)=>({slug,name,club:'Cedar Club',start_date:startDate,start_time:'08:00',city:'Hyderabad',listing:'run',status:'draft',entry_mode:'registration',registration_open:registrationOpen,results:false,drawn:false,divisions:[{id:'div-1',name:'Open doubles',kind:'doubles',rules:{},taken:0}]});
test('Player Studio shows Up next on RallyQ with a Register button, fits 320 px and day mode',async({page})=>{
 await page.route('https://*.supabase.co/**',route=>{const path=new URL(route.request().url()).pathname.split('/').at(-1);
  const json=path==='public_events'?[event('cedar-cup','Cedar Sample Cup','2099-01-10',true),event('maple-night','Maple Sample Night','2099-01-17',false)]:[];
  return route.fulfill({json});});
 await page.goto('#/public-player');
 const strip=page.getByRole('region',{name:'Up next on RallyQ',exact:true});
 await expect(strip).toBeVisible();
 await expect(strip.getByRole('link',{name:'Register: Cedar Sample Cup',exact:true})).toHaveAttribute('href','#/event-enter/cedar-cup~div-1');
 await expect(strip.getByRole('link',{name:'View event: Maple Sample Night',exact:true})).toHaveAttribute('href','#/event/maple-night');
 await expect(strip.getByRole('link',{name:'All events',exact:true})).toHaveAttribute('href','#/events');
 for(const width of [320,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}
 await page.getByRole('button',{name:'Switch to day mode',exact:true}).click();
 await expect(strip.getByRole('link',{name:'Register: Cedar Sample Cup',exact:true})).toBeVisible();
});
