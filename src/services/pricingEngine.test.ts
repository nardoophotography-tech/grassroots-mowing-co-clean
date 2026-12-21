import { describe, it, expect } from 'vitest';
import { calculateServicePrice, getDefaultPricingRules } from './pricingEngine';

describe('Pricing engine', () => {
  const rules = getDefaultPricingRules();
  const conditions = {
    timeSinceLastMow: 'under-2-weeks',
    grassHeight: 'short',
    thickness: 'light',
    obstacles: 'low',
    urgency: 'normal',
  } as const;

  it.each(['town_block', 'standard_yard', 'corner_blocks', 'large_lot_acreage', 'ultimate_property_gold'] as const)(
    'uses the current base price without GST for %s',
    packageId => {
      const result = calculateServicePrice(rules, packageId, 'one_off', 'standard', conditions, []);
      expect(result).toMatchObject({ basePrice: 129, subtotal: 129, gst: 0, gstRate: 0, total: 129, isQuoteRequired: false });
    },
  );

  it('requires a quote for a custom service', () => {
    expect(calculateServicePrice(rules, 'custom_quote', 'one_off', 'standard', conditions, []).isQuoteRequired).toBe(true);
  });

  it('does not apply hidden modifiers by default', () => {
    const result = calculateServicePrice(rules, 'town_block', 'one_off', 'standard', conditions, []);
    expect(result).toMatchObject({ tierAdjustment: 0, gradeAdjustment: 0, addOnTotal: 0, conditionSurcharge: 0 });
  });
});
