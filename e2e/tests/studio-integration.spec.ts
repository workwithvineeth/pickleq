import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const OWNER='11111111-1111-4111-8111-111111111111';
const PROFILE='22222222-2222-4222-8222-222222222222';
const PBC='a3f4f811-1760-452c-ac6d-0882eecb3b08';
async function fixture(page:Page,claimed=false){
 const b64=(v:object)=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const user={id:OWNER,email:'sample@example.test',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}};
 await page.addInitScript(session=>{localStorage.setItem('pq-club-auth',JSON.stringify(session));localStorage.setItem('pq-club-mode','server');},
 {access_token:`${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:OWNER,role:'authenticated',exp:4102444800})}.sig`,refresh_token:'fixture',expires_at:4102444800,token_type:'bearer',user});
 const claims:string[]=[];
 await page.route('https://*.supabase.co/**',route=>{
  const path=new URL(route.request().url()).pathname.split('/').at(-1);
  let json:unknown=[];
  if(path==='user')json=user;
  if(path==='is_platform_admin')json=false;
  if(path==='studio_my_players')json=claimed?[{player_id:PBC,profile_id:PROFILE,roster_ids:[PBC],name:'Akash Dhingra',club:'Pickleball Central',claimed_at:'2026-12-01'}]:[];
  if(path==='studio_dupr_profile')json={profile_id:PROFILE,name:'Akash Dhingra',public:true,mine:false,claimed:false,can_claim:false};
  if(path==='studio_search_profiles')json=[{profile_id:PROFILE,name:'Akash Dhingra',club:'Pickleball Central',claimed:false,mine:false}];
  if(path==='studio_profile_claim_preview')json={error:'Use the email on your original entry or ask your organiser for a private claim link.'};
  if(path==='studio_claim')claims.push(route.request().postData()??'');
  return route.fulfill({json});
 });
 return claims;
}

test('four Studio destinations and logo preserve player context; an ID never claims ownership',async({page})=>{
 const claims=await fixture(page);
 await page.goto('#/club-player-studio');
 await expect(page.getByRole('heading',{name:'Bring your matchdays home.'})).toBeVisible();
 const nav=page.getByRole('navigation',{name:'Player Studio',exact:true});
 for(const name of ['Home','Events','Practice','Club'])await expect(nav.getByRole('link',{name,exact:true})).toBeVisible();
 await nav.getByRole('link',{name:'Practice',exact:true}).click();
 await expect(page.getByLabel('Opponent name')).toBeVisible();
 await nav.getByRole('link',{name:'Club',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Find your next matchday'})).toBeVisible();
 await page.getByRole('link',{name:'RallyQ: My Player Studio home'}).click();
 await expect(page).toHaveURL(/#\/club-player-studio$/);
 await page.getByLabel('Find my Studio by DUPR ID').fill('abc123');
 await page.getByRole('button',{name:'Find my profile',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Claim it instead of creating a duplicate');
 expect(claims).toEqual([]);
 await page.getByRole('button',{name:'Claim this profile',exact:true}).click();
 await expect(page).toHaveURL(new RegExp(`#/club-claim/profile[.]${PROFILE}$`));
 await expect(page.getByRole('alert')).toContainText('email on your original entry');
 await expect(page.getByRole('button',{name:'Claim my matches',exact:true})).toHaveCount(0);
 expect(claims).toEqual([]);
 await page.goto('#/players');
 await expect(page.getByRole('heading',{name:'Find your player profile'})).toBeVisible();
 await expect(page.getByRole('link',{name:'View profile',exact:true})).toHaveAttribute('href',`#/public-player/${PROFILE}`);
});

test('Story returns to a public player profile and rejects external return addresses',async({page})=>{
 await page.goto('receipts/central-november-open/?story=1&return='+encodeURIComponent('#/public-player/'+PBC)+'#akash-dhingra');
 await expect(page.getByRole('link',{name:'Back to player profile',exact:true})).toHaveAttribute('href','../../#/public-player/'+PBC);
 await page.goto('receipts/central-november-open/?story=1&return='+encodeURIComponent('https://example.test/redirect')+'#akash-dhingra');
 await expect(page.getByRole('link',{name:'Back to My Studio',exact:true})).toHaveAttribute('href','../../#/club-player-studio');
});

test('the claimed PBC profile retains its original living card and exports a real Story PNG inside Studio',async({page})=>{
 await fixture(page,true);
 await page.goto('#/club-player-studio');
 const iframe=page.frameLocator('iframe[title="Akash Dhingra · Central November Open player card"]');
 await expect(iframe.getByText('Your living player card',{exact:true})).toBeVisible();
 await expect(iframe.locator('.pcard')).toHaveCount(0);
 await iframe.getByRole('button',{name:'Instagram Story',exact:true}).click();
 await expect(page).toHaveURL(/receipts\/central-november-open\/\?story=1&return=%23%2Fclub-player-studio#akash-dhingra$/);
 const save=page.getByRole('button',{name:'Save story image',exact:true});
 await expect(save).toBeEnabled();
 const downloadPromise=page.waitForEvent('download');await save.click();const download=await downloadPromise;
 expect(download.suggestedFilename()).toBe('rallyq-akash-dhingra-instagram-story.png');
 const bytes=await readFile((await download.path())!);
 expect([...bytes.subarray(0,8)]).toEqual([137,80,78,71,13,10,26,10]);
 expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1080,1920]);
 await page.getByRole('link',{name:'Back to My Studio',exact:true}).click();
 await expect(page).toHaveURL(/#\/club-player-studio$/);
 await expect(page.getByRole('link',{name:'Open full Tournament Receipt'})).toHaveAttribute('href',/\/receipts\/central-november-open\/#akash-dhingra$/);
 for(const width of [320,390,1280]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}
});
