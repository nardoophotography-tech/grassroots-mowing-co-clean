import {describe,it,expect} from 'vitest';
import { calculatePublicLawnPrice,mountIsaStandardRate } from '../src/services/publicLawnPricing';
import { getDefaultPricingRules } from '../src/services/pricingEngine';
const standard={timeSinceLastMow:'under-2-weeks',grassHeight:'short',thickness:'light',obstacles:'low',urgency:'normal'} as const;
const rules=getDefaultPricingRules();
describe('Mount Isa pricing preview',()=>{
  it.each([['town_block',129],['residential_standard',129],['premium_estate',129]] as const)(
    'shares fixed checkout and catalogue price for %s',(id,amount)=>{
      const result=calculatePublicLawnPrice(rules,id,'one_off','standard',standard,[]);
      expect(result).toMatchObject({total:amount,basePrice:amount,isQuoteRequired:false});
      expect(mountIsaStandardRate(id)).toBe(amount);
      expect(result.subtotal+result.gst).toBeCloseTo(amount,2);
    });
  it('quotes difficult access, overgrowth, urgency, and acreage',()=>{
    for(const variant of [{obstacles:'high'},{grassHeight:'tall'},{urgency:'urgent'}] as const){
      expect(calculatePublicLawnPrice(rules,'town_block','one_off','standard',{...standard,...variant},[]).isQuoteRequired).toBe(true);
    }
    expect(calculatePublicLawnPrice(rules,'acreage','one_off','standard',standard,[]).isQuoteRequired).toBe(true);
  });
});
