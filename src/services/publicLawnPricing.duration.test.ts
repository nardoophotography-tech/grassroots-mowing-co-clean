import { describe, expect, it } from 'vitest';
import type { ConditionFactors } from '../types';
import { getDefaultPricingRules } from './pricingEngine';
import { ALLOWED_DURATIONS, calculatePublicLawnPrice, mountIsaDurationPrice } from './publicLawnPricing';

const routine: ConditionFactors = {
  timeSinceLastMow: 'under-2-weeks',
  grassHeight: 'short',
  thickness: 'light',
  obstacles: 'low',
  urgency: 'normal',
};

const schedule = [
  [60, 12900], [90, 19350], [120, 25800], [150, 32250],
  [180, 38700], [210, 45150], [240, 51600],
];

describe('Public mowing duration prices', () => {
  it('offers only 60 to 240 minutes in half-hour steps', () => {
    expect(ALLOWED_DURATIONS).toEqual(schedule.map(([minutes]) => minutes));
  });

  it.each(schedule)('charges %i minutes at exactly %i cents', (minutes, cents) => {
    expect(mountIsaDurationPrice(minutes) * 100).toBe(cents);
    const rules = getDefaultPricingRules();
    for (const id of ['town_block', 'standard_yard', 'corner_blocks']) {
      // A stale configured base must not change the displayed or booked total.
      const stale = { ...rules, base: { ...rules.base, [id]: 75 } };
      const snapshot = calculatePublicLawnPrice(
        stale, id, 'one_off', 'standard', routine, [], 'standard', 0, minutes,
      );
      expect(snapshot).toMatchObject({
        isQuoteRequired: false, subtotal: cents / 100, total: cents / 100, gst: 0, gstRate: 0,
      });
    }
  });

  it.each([0, 30, 59, 60.5, 75, 121, 239, 241, 270, NaN, Infinity])(
    'rejects an invalid duration of %s minutes',
    minutes => expect(() => mountIsaDurationPrice(minutes)).toThrow(),
  );

  it('keeps non-standard services and conditions on the quote path', () => {
    const rules = getDefaultPricingRules();
    const estimate = (id: string, factors: Partial<ConditionFactors> = {}) =>
      calculatePublicLawnPrice(rules, id, 'one_off', 'standard', { ...routine, ...factors }, []);
    expect(estimate('large_lot_acreage').isQuoteRequired).toBe(true);
    expect(estimate('custom_quote').isQuoteRequired).toBe(true);
    expect(estimate('standard_yard', { obstacles: 'high' }).isQuoteRequired).toBe(true);
    expect(estimate('standard_yard', { grassHeight: 'very-tall' }).isQuoteRequired).toBe(true);
    expect(estimate('standard_yard', { urgency: 'urgent' }).isQuoteRequired).toBe(true);
  });
});
