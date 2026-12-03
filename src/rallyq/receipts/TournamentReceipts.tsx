import { useEffect } from 'react';
import type { Go } from '../../navigation';
import { PageHead, PublicShell } from '../shell/Shell';
import { RECEIPTS, receiptHref } from './receipts';

export function TournamentReceipts({ go }: { go: Go }) {
  useEffect(() => {
    const previous = document.title;
    document.title = 'Tournament Receipts · RallyQ';
    return () => { document.title = previous; };
  }, []);
  return <PublicShell go={go} active="receipts" footNote="Your game. On the record.">
    <PageHead cap="No sign-in needed" title="Tournament Receipts" sub="Find your card. Replay your matches. Keep your day." />
    <section aria-label="Published tournament receipts" className="grid g2">
      {RECEIPTS.map(receipt => <article key={receipt.slug} className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <span className="cap">{receipt.club} · {receipt.city}</span>
        <h2 className="disp" style={{ margin: 0 }}>{receipt.name}</h2>
        <p className="mut" style={{ margin: 0 }}>28 November 2026 · {receipt.players} player receipts</p>
        <p style={{ margin: 0 }}>Your results, Match DNA and original living player card, ready for Instagram Stories.</p>
        <a className="btn" href={receiptHref(receipt.slug)}>Find your receipt</a>
      </article>)}
    </section>
  </PublicShell>;
}
