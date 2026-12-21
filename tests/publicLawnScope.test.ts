import { describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { resolvePublicLawnScope, lawnScopeDescription } from '../src/services/publicLawnScope';
import { calculatePublicLawnPrice } from '../src/services/publicLawnPricing';
import { getDefaultPricingRules } from '../src/services/pricingEngine';
import { reservePublicBooking } from '../src/server/publicBooking';

const scope = {size:'up_to_250',grass:'maintained',access:'easy',frequency:'one-off',extras:false} as const;
const factors = {timeSinceLastMow:'under-2-weeks',grassHeight:'short',thickness:'light',obstacles:'low',urgency:'normal'} as const;
const request = {
  requestId:'11111111-1111-4111-8111-111111111111',
  date:'2099-01-05',timeSlot:'morning',suburb:'Sample',address:'1 Test Street',
  name:'Test',phone:'',email:'test@example.invalid',clientType:'one_off',
  servicePackage:'standard_yard',serviceGrade:'standard',squareFootage:0,
  lawnScope:scope,conditionFactors:factors,addOnIds:[],expectedPriceCents:12900,
};

describe('public lawn scope', () => {
  it('assigns a fixed scope and price without a customer-selected duration', () => {
    const cases = [
      ['up_to_100','town_block',60,129],
      ['up_to_250','standard_yard',60,129],
      ['up_to_500','corner_blocks',90,193.5],
    ] as const;
    for (const [size,servicePackage,minutes,price] of cases) {
      const result = resolvePublicLawnScope({...scope,size});
      expect(result).toEqual({kind:'booking',servicePackage,minutes});
      if (result.kind !== 'booking') throw new Error('Expected a booking');
      const snapshot = calculatePublicLawnPrice(getDefaultPricingRules(),result.servicePackage,'one_off','standard',factors,[],'standard',0,result.minutes);
      expect(snapshot.total).toBe(price);
    }
  });
  it('requires a quote for uncertain, complex, recurring or additional work', () => {
    for (const change of [
      {size:'over_500'}, {size:'unsure'}, {grass:'overgrown'}, {grass:'unsure'},
      {access:'difficult'}, {access:'unsure'}, {frequency:'weekly'},
      {frequency:'fortnightly'}, {extras:true},
    ] as const) {
      expect(resolvePublicLawnScope({...scope,...change}).kind).toBe('quote');
    }
    expect(resolvePublicLawnScope({}).kind).toBe('incomplete');
    expect(lawnScopeDescription({...scope,frequency:'weekly',extras:true})).toContain('weekly');
  });
});

describe('booking scope validation', () => {
  it('rejects a cheaper package, an old duration field and quote-only work before accessing storage', async () => {
    const runTransaction = vi.fn();
    const db = {runTransaction} as unknown as Firestore;
    for (const change of [
      {servicePackage:'town_block'},
      {estimatedDurationMinutes:60},
      {lawnScope:{...scope,size:'up_to_500'},servicePackage:'standard_yard'},
      {lawnScope:{...scope,grass:'overgrown'}},
      {lawnScope:{...scope,frequency:'weekly'}},
      {addOnIds:['extra']},
      {serviceGrade:'heavy'},
      {squareFootage:500},
    ]) {
      await expect(reservePublicBooking(db,{...request,...change})).rejects.toMatchObject({code:'INVALID_REQUEST'});
    }
    expect(runTransaction).not.toHaveBeenCalled();
  });
  it('accepts the shape of a standard scope and proceeds to the transaction', async () => {
    const runTransaction = vi.fn();
    const collection = vi.fn(() => ({doc:vi.fn(() => ({id:'test'}))}));
    const sentinel = new Error('test transaction boundary');
    runTransaction.mockRejectedValue(sentinel);
    await expect(reservePublicBooking({runTransaction,collection} as unknown as Firestore,request)).rejects.toBe(sentinel);
    expect(runTransaction).toHaveBeenCalledOnce();
  });
});

function testDatabase() {
  const records = new Map<string, any>();
  records.set('settings/business', {
    pricing:getDefaultPricingRules(),
    suburbSchedules:[{suburb:'Sample',availableDays:[1,2,3,4,5]}],
  });
  let nextId = 0;
  const ref = (collection:string,id:string) => ({collection,id,key:collection+'/'+id});
  const db = {
    collection(collection:string) {
      const query = {collection,query:true,where(){return query;}};
      return {doc:(id?:string) => ref(collection,id ?? 'job-'+(++nextId)), where:query.where};
    },
    async runTransaction(fn:(tx:any)=>Promise<unknown>) {
      const writes:Array<[string,any]> = [];
      const tx = {
        async get(r:any) {
          const value = records.get(r.key);
          return {exists:value !== undefined, data:()=>value, get:(key:string)=>value?.[key], docs:[]};
        },
        set(r:any,value:any) {writes.push([r.key,value]);},
        create(r:any,value:any) {writes.push([r.key,value]);},
      };
      const result = await fn(tx);
      for (const [key,value] of writes) records.set(key,value);
      return result;
    },
  };
  return {db:db as unknown as Firestore, records};
}

describe('server-calculated booking totals', () => {
  const now = Date.parse('2027-01-01T00:00:00+10:00');
  const large = {...request,date:'2027-01-04',servicePackage:'corner_blocks',
    lawnScope:{...scope,size:'up_to_500'},expectedPriceCents:19350};
  it('rejects a manipulated price without writing a booking', async () => {
    const {db,records} = testDatabase();
    await expect(reservePublicBooking(db,{...large,expectedPriceCents:12900},undefined,now))
      .rejects.toMatchObject({code:'PRICE_CHANGED'});
    expect([...records.keys()]).toEqual(['settings/business']);
  });
  it('stores the server price and scope once, then safely replays the request', async () => {
    const {db,records} = testDatabase();
    const first = await reservePublicBooking(db,large,undefined,now);
    const second = await reservePublicBooking(db,large,undefined,now);
    expect(first.replayed).toBe(false);
    expect(second).toMatchObject({jobId:first.jobId,replayed:true});
    expect(records.get('jobs/'+first.jobId)).toMatchObject({
      price:193.5,estimatedDurationMinutes:90,lawnScope:large.lawnScope,
    });
    expect([...records.keys()].filter(key=>key.startsWith('jobs/'))).toHaveLength(1);
  });
});
