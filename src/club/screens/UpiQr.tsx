import { useMemo } from 'react';
import { upiQrPath } from '../upiQr';

/** A UPI QR code the player scans with any UPI app. White tile so every scanner reads it, light or dark mode. */
export function UpiQr({ link, label, size = 200 }: { link: string; label: string; size?: number }) {
  const q = useMemo(() => upiQrPath(link), [link]);
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${q.size} ${q.size}`} shapeRendering="crispEdges"
      style={{ display: 'block', background: '#FFFFFF', borderRadius: 12, flex: 'none' }}>
      <path d={q.d} fill="#06140D" />
    </svg>
  );
}
