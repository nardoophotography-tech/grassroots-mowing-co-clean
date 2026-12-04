import { describe, expect, it } from 'vitest';
import { addressWhere, decodeLots, toMapPoint } from '../src/utils/queenslandLots';
const feature = (statedarea: unknown, statedareaunit: string, lotplan='7SP200500') => ({
  attributes:{ lotplan, statedarea, statedareaunit }, geometry:{ rings:[[[1,1],[1,2],[2,2],[1,1]]] }
});
describe('whole block map',()=>{
  it('uses a scoped exact address, expands common abbreviations and rejects unit addresses',()=>{
    expect(addressWhere('23 West St.')).toContain("UPPER(street_full)='WEST STREET'");
    expect(addressWhere('23 West St.')).toContain("UPPER(local_authority)='MOUNT ISA CITY'");
    expect(addressWhere('3/23 West Street')).toBeNull();
    expect(addressWhere("23 O'Neil St")).toContain("O''NEIL");
    expect(addressWhere('23 WEST STREET;')).toBeNull();
  });
  it('reports only the recorded lot area, with documented unit conversion',()=>{
    expect(decodeLots([feature(810,'Square Meter')])[0].area).toBe(810);
    expect(decodeLots([feature(1.5,'Hectare')])[0].area).toBe(15000);
    expect(decodeLots([feature(810,'unknown')])[0].area).toBeNull();
    expect(decodeLots([feature(0,'Square Meter')])[0].area).toBeNull();
  });
  it('does not add two polygon pieces or present inconsistent area as fact',()=>{
    const same=decodeLots([feature(810,'Square Meter'),feature(810,'Square Meter')]);
    expect(same).toHaveLength(1);
    expect(same[0].area).toBe(810);
    expect(decodeLots([feature(810,'Square Meter'),feature(820,'Square Meter')])[0].area).toBeNull();
  });
  it('places Mount Isa in the expected map coordinates',()=>{
    const [x,y]=toMapPoint(139.4927,-20.7257);
    expect(x).toBeGreaterThan(15500000);
    expect(y).toBeLessThan(-2300000);
  });
});
