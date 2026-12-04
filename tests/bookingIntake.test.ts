import { describe, expect, it } from 'vitest';
import { countsForAvailability, intakeFields, intakeKind, isUnscheduledQuote } from '@/utils/bookingIntake';

describe('website booking intake', () => {
  it('routes explicitly requested quotes, acreage and custom priced work to a quote', () => {
    expect(intakeKind(true, 'standard_yard', false)).toBe('quote');
    expect(intakeKind(false, 'large_lot_acreage', false)).toBe('quote');
    expect(intakeKind(false, 'custom_quote', true)).toBe('quote');
    expect(intakeKind(false, 'standard_yard', false)).toBe('booking');
  });

  it('records a draft quote without a date, a capacity hold or a paid state', () => {
    const quote = intakeFields('quote', '2026-12-14', 'afternoon');
    expect(quote).toMatchObject({ status: 'quoted', quoteStatus: 'draft', scheduledDate: 0, paymentStatus: 'unpaid' });
    expect(isUnscheduledQuote(quote)).toBe(true);
    expect(countsForAvailability(quote)).toBe(false);
  });

  it('requires a date for a booking and counts a real scheduled slot', () => {
    expect(() => intakeFields('booking')).toThrow();
    const job = intakeFields('booking', '2026-12-14', 'afternoon');
    expect(job).toMatchObject({ status: 'scheduled', scheduledDate: Date.UTC(2026,11,14), timeSlot: 'afternoon', paymentStatus: 'pending' });
    expect(countsForAvailability(job)).toBe(true);
  });

  it('keeps approved historical quotes but excludes legacy unapproved holds', () => {
    const old = { ...intakeFields('booking', '2026-12-14'), billingType: 'quote-required' };
    expect(countsForAvailability(old)).toBe(false);
    expect(countsForAvailability({...old, quoteStatus:'approved'})).toBe(true);
    expect(countsForAvailability({...old, status:'cancelled'})).toBe(false);
  });
});
