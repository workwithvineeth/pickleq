import { describe, expect, it } from 'vitest';
import cardSource from '../../../public/receipts/central-november-open/original-cards.js?raw';
import html from '../../../public/receipts/central-november-open/index.html?raw';
import css from '../../../public/receipts/central-november-open/cards.css?raw';
import { parseRoute } from '../../navigation';
import { RECEIPTS, receiptForEvent, receiptHref } from './receipts';

describe('public tournament receipts', () => {
  it('opens the public route and keeps direct player links inside the current deployment', () => {
    expect(parseRoute('#/receipts')).toEqual({ name: 'receipts' });
    expect(receiptHref('central-november-open', 'player-one', '/preview/')).toBe('/preview/receipts/central-november-open/#player-one');
    expect(receiptHref('../other', undefined, '/')).toBe('/receipts/..%2Fother/');
  });
  it('links only the published event, never another date or another club event', () => {
    expect(receiptForEvent({ name: 'Central November Open', startDate: '2026-11-28' })).toBe(RECEIPTS[0]);
    expect(receiptForEvent({ name: 'Central November Open', startDate: '2027-11-28' })).toBeUndefined();
    expect(receiptForEvent({ name: 'Lakeside November Open', startDate: '2026-11-28' })).toBeUndefined();
  });
  it('ships all original home and living cards and the self-contained export assets', () => {
    const cards = (JSON.parse(cardSource.slice(cardSource.indexOf('=') + 1).trim().replace(/;$/, '')) as { cards: { slug: string; home: string; collectible: string }[] }).cards;
    expect(cards).toHaveLength(42);
    expect(new Set(cards.map(card => card.slug)).size).toBe(42);
    for (const card of cards) {
      expect(card.home).toContain('class="pcard');
      expect(card.collectible).toContain('class="lp-stage"');
    }
    expect(html).toContain('src="export-assets.js"');
    expect(html).toContain('src="vendor/html-to-image.js"');
    expect(html).not.toContain('https://fonts.googleapis.com');
    expect(css).toContain('font-stretch:66%');
    expect(css).toContain('grid-template-columns:repeat(auto-fill,minmax(250px,1fr))');
  });
});
