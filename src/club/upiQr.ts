import qrcode from 'qrcode-generator';

/**
 * A scannable QR for a UPI payment link (upi://pay?...), as an SVG path.
 * Any UPI app (GPay, PhonePe, Paytm, BHIM) reads it with the payee, amount and note filled in.
 * RallyQ never sees or holds the money: the code only points the player's app at the organiser.
 */
export function upiQrPath(link: string, quiet = 2): { size: number; d: string } {
  const q = qrcode(0, 'M');
  q.addData(link);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  return { size: n + quiet * 2, d };
}
