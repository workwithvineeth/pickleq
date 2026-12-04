import {afterEach,expect,it} from 'vitest';
import receiptSource from '../../../public/receipts/central-november-open/app.js?raw';
const accountFunction=receiptSource.slice(receiptSource.indexOf('function renderReceiptAccount('),receiptSource.indexOf('function bindReceiptAccount('));
function start(embedded=false){document.body.innerHTML='<main id="app"><header class="site-header"><div class="header-right"></div></header></main>';return new Function('embeddedCard','$',accountFunction+';return renderReceiptAccount;')(embedded,(selector:string)=>document.querySelector(selector)) as (signedIn:boolean)=>void;}
afterEach(()=>document.body.replaceChildren());
it('shows sign out in the receipt header only for a signed-in account',()=>{const render=start();render(false);expect(document.querySelector('.receipt-sign-out')).toBeNull();render(true);expect(document.querySelector('.site-header .header-right .receipt-sign-out')).toHaveTextContent('Sign out');render(false);expect(document.querySelector('.receipt-sign-out')).toBeNull();});
it('does not duplicate account controls inside embedded player cards',()=>{const render=start(true);render(true);expect(document.querySelector('.receipt-sign-out')).toBeNull();});
