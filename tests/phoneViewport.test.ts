import {describe,expect,it} from 'vitest';
import {phoneViewZoom} from '../src/utils/phoneViewport';
const phone={layoutWidth:980,screenWidth:393,visualWidth:980,visualScale:393/980,touch:true,requested:false,portrait:true};
describe('public phone view recovery',()=>{
 it('fits a portrait touch phone even when the document reports desktop width',()=>expect(phoneViewZoom(phone)).toBeCloseTo(980/393));
 it('works even when desktop mode also widens the screen width but visual scale exposes the phone width',()=>expect(phoneViewZoom({...phone,screenWidth:980})).toBeCloseTo(980/393));
 it('leaves ordinary phone, desktop, and tablet viewports alone',()=>{
   expect(phoneViewZoom({...phone,layoutWidth:393,visualWidth:393,visualScale:1})).toBe(1);
   expect(phoneViewZoom({...phone,touch:false})).toBe(1);
   expect(phoneViewZoom({...phone,screenWidth:820,visualWidth:820,visualScale:1})).toBe(1);
 });
 it('only uses the explicit phone link fallback on a touch device with a wide layout',()=>{
   expect(phoneViewZoom({...phone,requested:true,screenWidth:980,visualWidth:980,visualScale:1})).toBeCloseTo(980/393);
   expect(phoneViewZoom({...phone,requested:true,touch:false})).toBe(1);
 });
});
