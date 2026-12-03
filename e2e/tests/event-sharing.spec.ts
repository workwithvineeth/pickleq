import {expect,test} from '@playwright/test';

test('public event sharing works on a small phone without creating an entry',async({page})=>{
 await page.route('https://*.supabase.co/**',route=>route.fulfill({json:null}));
 await page.setViewportSize({width:320,height:700});
 await page.goto('#/event/pq-demo-night');
 const share=page.getByRole('button',{name:'Share event',exact:true});
 await expect(share).toBeVisible();
 await expect(page.getByText('Spots filled',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('img',{name:'Poster for PQ Demo Night'})).toBeVisible();
 await share.click();
 const dialog=page.getByRole('dialog',{name:'Share event'});
 await expect(dialog).toBeVisible();
 const link=await dialog.getByLabel('Event link',{exact:true}).inputValue();
 expect(new URL(link).hash).toBe('#/event/pq-demo-night');
 const wa=new URL((await dialog.getByRole('link',{name:'Share on WhatsApp'}).getAttribute('href'))!);
 expect(wa.origin).toBe('https://wa.me');
 expect(wa.searchParams.get('text')).toContain(link);
 const ad=new URL(await dialog.getByLabel('Instagram ad destination').inputValue());
 expect(ad.searchParams.get('utm_source')).toBe('instagram');
 expect(ad.hash).toBe('#/event/pq-demo-night');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
 await page.keyboard.press('Escape');
 await expect(dialog).toHaveCount(0);
 await expect(share).toBeFocused();
 await page.goto(ad.href);
 await expect(share).toBeVisible();
});
