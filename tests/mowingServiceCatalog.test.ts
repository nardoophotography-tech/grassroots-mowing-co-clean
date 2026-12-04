import {describe,expect,it} from 'vitest';
import {mowingService} from '../src/utils/mowingServiceCatalog';
import {intakeKind} from '../src/utils/bookingIntake';
describe('public mowing service terminology',()=>{
  it.each([
    ['town_block','Small Residential Lawn'],['residential_standard','Medium Residential Lawn'],
    ['standard_yard','Medium Residential Lawn'],['premium_estate','Large Residential Lawn'],
    ['corner_blocks','Large Residential Lawn'],
  ])('uses residential names for %s', (id,name)=>{
    expect(mowingService(id,'Old Firestore title').name).toBe(name);
    expect(intakeKind(false,id,false)).toBe('booking');
  });
  it.each(['acreage','large_lot_acreage','ultimate','ultimate_property_gold','custom','custom_quote'])
      ('keeps nonstandard job %s out of the schedule',(id)=>{
        expect(mowingService(id).quoteOnly).toBe(true);
        expect(intakeKind(false,id,false)).toBe('quote');
      });
  it('does not overwrite names of other services',()=>{
    expect(mowingService('unlisted','Owner-supplied name','Owner description').name).toBe('Owner-supplied name');
  });
});
