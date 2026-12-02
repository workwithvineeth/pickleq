import catalogue from '../../../public/receipts/catalogue.json?raw';

interface PublishedReceipt { slug: string; name: string; club: string; date: string; city: string; players: number }
/** Real event records belong to the published catalogue, separate from fictional sample screens. */
export const RECEIPTS: readonly PublishedReceipt[] = JSON.parse(catalogue);

export function receiptHref(slug: string, player?: string, base = import.meta.env.BASE_URL) {
  return `${base}receipts/${encodeURIComponent(slug)}/${player ? '#' + encodeURIComponent(player) : ''}`;
}

/** Match the published event, never a visitor's private Studio or another tournament. */
export function receiptForEvent(event: { name: string; startDate: string }) {
  const words = event.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return RECEIPTS.find(receipt => event.startDate === receipt.date && words.includes('central') && words.includes('november'));
}
