import {describe,expect,it} from 'vitest';
import {standardPackageForBlock} from '../src/utils/propertyPricing';
import {mountIsaStandardRate} from '../src/services/publicLawnPricing';
describe('whole block standard quote',()=>{
 it.each([[100,80],[100.01,100],[250,100],[250.01,130],[500,130],[500.01,undefined],[0,undefined],[null,undefined],[NaN,undefined]])('quotes area %s at %s',(area,price)=>{
  const service=standardPackageForBlock(area);
  expect(service ? mountIsaStandardRate(service) : undefined).toBe(price);
 });
});
