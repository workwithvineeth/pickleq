import {expect,it} from 'vitest';
import published from '../../../public/receipts/central-november-open/players.json?raw';
import cards from '../../../public/receipts/central-november-open/original-cards.js?raw';
import {receiptsForPlayers} from './playerReceipts';
it('maps all 42 original cards to exact existing roster identities',()=>{const players=JSON.parse(published) as {playerId:string;slug:string}[];const originals=JSON.parse(cards.replace(/^window.ORIGINAL_CARDS\s*=\s*/, '').replace(/;\s*$/,'')) as {cards:{slug:string}[]};expect(players).toHaveLength(42);expect(new Set(players.map(p=>p.playerId)).size).toBe(42);expect(players.map(p=>p.slug).sort()).toEqual(originals.cards.map(p=>p.slug).sort());for(const p of players){const found=receiptsForPlayers([p.playerId,p.playerId]);expect(found).toHaveLength(1);expect(found[0].href).toContain('#'+p.slug);expect(found[0].cardHref).toContain('?embed=card#'+p.slug);}});
it('never links a receipt just because a name looks similar',()=>{expect(receiptsForPlayers(['unknown-player'])).toEqual([]);});
