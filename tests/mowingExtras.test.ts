import {describe,it,expect} from 'vitest';
import {PUBLIC_MOWING_EXTRAS,mowingExtra,mowingQuoteLink,mowingQuoteNotes,publicPhone} from '../src/utils/mowingExtras';
describe('quote-only additional services',()=>{
  it('does not market included mowing tasks or chemical treatments as extras',()=>{
    const ids=PUBLIC_MOWING_EXTRAS.map(x=>x.id) as string[];
    for(const id of ['edging','blowing','whipper-snipping','weed-spraying','fertiliser-treatment','yearly-analysis']) expect(ids).not.toContain(id);
  });
  it('creates explicit quote links for recognised extras',()=>{
    expect(mowingQuoteLink('green-waste')).toBe('/booking?package=custom&extra=green-waste');
    expect(mowingExtra('unrecognised')).toBeUndefined();
    expect(mowingQuoteLink('unrecognised')).toBe('/booking?package=custom');
  });
  it('saves chosen service descriptions without duplications or unknown options',()=>{
    expect(mowingQuoteNotes(['hedges-pruning','hedges-pruning','unrecognised'],'  Front fence  ')).toBe('Requested extras: Hedge trimming and light pruning.\n\nFront fence');
    expect(mowingQuoteNotes([],' Other work ')).toBe('Other work');
  });
  it('never publishes a placeholder phone',()=>{
    expect(publicPhone('0400 000 000')).toBe('');
    expect(publicPhone('')).toBe('');
    expect(publicPhone('0412 345 678')).toBe('0412 345 678');
  });
});
