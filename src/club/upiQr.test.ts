import { describe, expect, it } from 'vitest';
import { upiQrPath } from './upiQr';
import { upiLink } from './registration';

describe('upiQrPath', () => {
  it('makes a square code with a quiet zone for a UPI link', () => {
    const link = upiLink('bigshots@upi', 'BigShots Pickleball', 1400, 'BigShots Open: Open Doubles');
    const { size, d } = upiQrPath(link);
    expect(size).toBeGreaterThanOrEqual(25); // version 1 is 21 modules + 2×2 quiet
    expect(d.startsWith('M')).toBe(true);
    // the quiet zone stays empty: nothing drawn in row 0 or column 0
    expect(d).not.toMatch(/M0 |M\d+ 0h/);
  });
  it('changes when the amount changes, so the code always carries the right fee', () => {
    const a = upiQrPath(upiLink('x@upi', 'Club', 1400, 'n')).d;
    const b = upiQrPath(upiLink('x@upi', 'Club', 1500, 'n')).d;
    expect(a).not.toEqual(b);
  });
});
