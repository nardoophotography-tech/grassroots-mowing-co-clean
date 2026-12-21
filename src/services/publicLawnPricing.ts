import { calculateServicePrice } from './pricingEngine.js';
import { mowingService } from '../utils/mowingServiceCatalog.js';
import type { AddOn, BillingType, ClientType, ConditionFactors, PricingRules, ServiceGrade } from '../types';

const HOURLY_RATE = 129;
const ALLOWED_DURATIONS = [60, 90, 120, 150, 180, 210, 240];
const standardRates: Record<string,number> = { town_block: HOURLY_RATE, residential_standard: HOURLY_RATE, standard_yard: HOURLY_RATE, premium_estate: HOURLY_RATE, corner_block: HOURLY_RATE, corner_blocks: HOURLY_RATE };

export function mountIsaStandardRate(id:string):number|undefined {
  return Object.hasOwn(standardRates,id) ? standardRates[id] : undefined;
}

export function mountIsaDurationPrice(durationMinutes:number):number {
  if (!ALLOWED_DURATIONS.includes(durationMinutes)) throw new Error('Bookings require a 60-minute minimum and additional 30-minute increments.');
  return Math.round(HOURLY_RATE * durationMinutes / 60);
}

export function calculatePublicLawnPrice(rules:PricingRules, id:string, clientType:ClientType, grade:ServiceGrade, factors:ConditionFactors, addOns:AddOn[], billingType:BillingType='standard', squareFootage=0, durationMinutes=60) {
  const snapshot=calculateServicePrice(rules,id,clientType,grade,factors,addOns,billingType,squareFootage);
  const rate=mountIsaStandardRate(id);
  if (rate===undefined) return {...snapshot,isQuoteRequired:true};
  const fitsStandard = billingType==='standard' && grade==='standard' && addOns.length===0 &&
    (factors.timeSinceLastMow==='under-2-weeks'||factors.timeSinceLastMow==='2-4-weeks') &&
    (factors.grassHeight==='short'||factors.grassHeight==='medium') &&
    (factors.thickness==='light'||factors.thickness==='medium') && factors.obstacles==='low' && factors.urgency==='normal';
  if (!fitsStandard) return {...snapshot,isQuoteRequired:true};
  const total=mountIsaDurationPrice(durationMinutes);
  return {...snapshot, packageName:mowingService(id,snapshot.packageName).name, basePrice:rate, subtotal:total, gst:0, gstRate:0, total, addOnTotal:0, addOns:[], gradeAdjustment:0, conditionSurcharge:0, urgencySurcharge:0, tierAdjustment:0, isQuoteRequired:false};
}