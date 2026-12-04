import { calculateServicePrice } from './pricingEngine.js';
import { deriveGstFromInclusive } from '../utils/money.js';
import { mowingService } from '../utils/mowingServiceCatalog.js';
import type { AddOn, BillingType, ClientType, ConditionFactors, PricingRules, ServiceGrade } from '../types';

const standardRates: Record<string,number> = {
  town_block:80,
  residential_standard:100,
  standard_yard:100,
  premium_estate:130,
  corner_block:130,
  corner_blocks:130,
};

export function mountIsaStandardRate(id:string):number|undefined {
  return Object.hasOwn(standardRates,id) ? standardRates[id] : undefined;
}

export function calculatePublicLawnPrice(
  rules:PricingRules, id:string, clientType:ClientType, grade:ServiceGrade,
  factors:ConditionFactors, addOns:AddOn[], billingType:BillingType='standard', squareFootage=0,
) {
  const snapshot=calculateServicePrice(rules,id,clientType,grade,factors,addOns,billingType,squareFootage);
  const rate=mountIsaStandardRate(id);
  if (rate===undefined) return {...snapshot,isQuoteRequired:true};
  const fitsStandard = billingType==='standard' && grade==='standard' && addOns.length===0 &&
    (factors.timeSinceLastMow==='under-2-weeks'||factors.timeSinceLastMow==='2-4-weeks') &&
    (factors.grassHeight==='short'||factors.grassHeight==='medium') &&
    (factors.thickness==='light'||factors.thickness==='medium') &&
    factors.obstacles==='low' && factors.urgency==='normal';
  if (!fitsStandard) return {...snapshot,isQuoteRequired:true};
  const money=deriveGstFromInclusive(rate);
  return {
    ...snapshot, packageName:mowingService(id,snapshot.packageName).name, basePrice:rate,total:rate,
    subtotal:money.subtotal,gst:money.gstAmount,addOnTotal:0,addOns:[],
    gradeAdjustment:0,conditionSurcharge:0,urgencySurcharge:0,tierAdjustment:0,isQuoteRequired:false,
  };
}
