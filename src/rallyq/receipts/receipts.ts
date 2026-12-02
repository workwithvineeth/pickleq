/** Published, read-only tournament receipts. Each edition preserves its event's card design. */
export const RECEIPTS = [{ slug: 'central-november-open', name: 'Central November Open', club: 'Pickleball Central', date: '2026-11-28', city: 'Hyderabad', players: 42 }] as const;

export function receiptHref(slug: string, player?: string, base = import.meta.env.BASE_URL) {
  return `${base}receipts/${encodeURIComponent(slug)}/${player ? '#' + encodeURIComponent(player) : ''}`;
}

/** Match the published event, never a visitor's private Studio or another tournament. */
export function receiptForEvent(event: { name: string; startDate: string }) {
  const words = event.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return RECEIPTS.find(receipt => event.startDate === receipt.date && words.includes('central') && words.includes('november'));
}
