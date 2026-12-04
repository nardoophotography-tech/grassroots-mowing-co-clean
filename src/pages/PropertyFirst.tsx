import { standardPackageForBlock } from '@/utils/propertyPricing';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { WholeBlockMap } from '@/components/WholeBlockMap';
import { mountIsaStandardRate } from '@/services/publicLawnPricing';
import { addressesOnProperty, getPropertyLot, predictPropertyAddresses, propertyAddressWhere, type Lot, type PropertyAddress } from '@/utils/queenslandLots';

const btn='min-h-11 rounded-lg border border-charcoal/25 px-3 py-2 text-left font-semibold underline focus-visible:outline';
const format=new Intl.NumberFormat('en-AU',{maximumFractionDigits:2});
export function PropertyFirst(){
 const [input,setInput]=useState('');
 const [suggestions,setSuggestions]=useState<PropertyAddress[]>([]);
 const [matches,setMatches]=useState<PropertyAddress[]>([]);
 const [address,setAddress]=useState<PropertyAddress>();
 const [lot,setLot]=useState<Lot>();
 const [status,setStatus]=useState('');
 const [searchEnabled,setSearchEnabled]=useState(false);
 const [manual,setManual]=useState(false);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 useEffect(()=>{
  if(!searchEnabled||manual||address||!propertyAddressWhere(input))return;
  const c=new AbortController();
  const timer=setTimeout(()=>{
   setStatus('Finding addresses…');
   predictPropertyAddresses(input,c.signal).then(rows=>{
    if(c.signal.aborted)return;
    setSuggestions(rows);
    setStatus(rows.length?'Select your address.':'No address matched. Try the map or enter your details manually.');
   }).catch(()=>{if(!c.signal.aborted)setStatus('Address suggestions unavailable. Try the map or continue manually.');}).finally(()=>clearTimeout(timeout));
  },350);
  const timeout=setTimeout(()=>{c.abort();setStatus('Address suggestions are taking too long. Try the map or continue manually.');},12000);
  return ()=>{clearTimeout(timer);clearTimeout(timeout);c.abort();};
 },[input,address,manual,searchEnabled]);
 const findLot=async(a:PropertyAddress)=>{
  active.current?.abort();
  const c=new AbortController();active.current=c;
  setAddress(a);setSuggestions([]);setLot(undefined);setStatus('Checking the recorded block size…');
  const timeout=setTimeout(()=>c.abort('timeout'),14000);
  try {const l=await getPropertyLot(a.lotId,c.signal);if(!c.signal.aborted){setLot(l);setStatus(l?'':'That address doesn’t have a verified lot match. Try the map or continue manually.');}}
  catch {if(!c.signal.aborted||c.signal.reason==='timeout')setStatus('Couldn’t verify the block size. Try the map or continue manually.');}
  finally{clearTimeout(timeout);}
 };
 const selectMap=async(l:Lot)=>{
  active.current?.abort();
  const c=new AbortController();active.current=c;
  setSearchEnabled(false);setAddress(undefined);setSuggestions([]);setMatches([]);setLot(l);setStatus('Checking addresses for this block…');
  const timeout=setTimeout(()=>c.abort('timeout'),14000);
  try{
   const rows=await addressesOnProperty(l.id,c.signal);
   if(c.signal.aborted)return;
   setMatches(rows);
   if(rows.length===1)setAddress(rows[0]);
   setStatus(rows.length>1?'Choose the service address for the selected block.':rows.length===1?'':'No street address matched. Keep the selected block and enter the address manually.');
  }catch{if(!c.signal.aborted||c.signal.reason==='timeout')setStatus('Couldn’t match an address. You can continue manually.');}
  finally{clearTimeout(timeout);}
 };
 const area=lot?.area;
 const tier=standardPackageForBlock(area);
 const price=tier ? mountIsaStandardRate(tier):undefined;
 return <main className="min-h-screen bg-cream p-4 text-charcoal sm:p-8">
  <div className="mx-auto max-w-xl space-y-4 rounded-2xl bg-white p-4 sm:p-6">
   <p className="text-sm font-semibold">GrassRoots · Book a service</p>
   <h1 className="text-2xl font-bold">Find your property</h1>
   <p>Type your address and choose a suggestion, or find your block on the map.</p>
   <label className="block font-semibold">Street address
    <input className="mt-1 min-h-12 w-full rounded-lg border border-charcoal/35 px-3 text-base" value={input} autoComplete="street-address"
     placeholder="House number and street" onFocus={()=>setSearchEnabled(true)}
     onChange={e=>{active.current?.abort();setSearchEnabled(true);setInput(e.target.value);setAddress(undefined);setLot(undefined);setMatches([]);setSuggestions([]);setStatus('');}}/>
   </label>
   <p className="text-xs">Address suggestions use Queensland’s public land records.</p>
   {!!suggestions.length && <ul className="space-y-1" aria-label="Address suggestions">{suggestions.map(a=><li key={a.label+a.lotId}>
    <button type="button" className={btn+' w-full'} onClick={()=>{setInput(a.street);void findLot(a)}}>{a.label} · {a.lotId}</button>
   </li>)}</ul>}
   <WholeBlockMap address={input} suburb="" label="Find my home" onPick={selectMap} />
   {status && <p role="status" className="text-sm">{status}</p>}
   {matches.length>1 && <ul className="space-y-2" aria-label="Addresses on selected block">{matches.map(a=><li key={a.label+a.lotId}><button type="button" className={btn} onClick={()=>{setAddress(a);setMatches([]);setStatus('')}}>{a.label}</button></li>)}</ul>}
   {address && <p className="text-sm">Selected address: <strong>{address.label}</strong></p>}
   {lot && <section className="rounded-lg border border-ochre/30 bg-[#faedcf] p-3" aria-label="Property price preview">
     {area==null?<strong>Recorded block size unavailable</strong>:<strong>Whole block: {format.format(area)} m²</strong>}
     {price!==undefined ? <p>Standard mow: <strong>${format.format(price)}</strong>. For maintained lawns with standard access.</p>
       : <p>A separate quote is needed for this block.</p>}
   </section>}
   {lot && address && <div className="flex flex-wrap items-center gap-3">
    <Link className="inline-flex min-h-12 items-center rounded-xl bg-charcoal px-4 font-bold text-white" to={tier ? '/booking?type=one_off&package='+tier : '/booking?package=custom'}
      state={{property:{street:address.street,suburb:address.suburb,lotId:lot.id,area:lot.area}}}>{tier?'Continue to book':'Continue to request a quote'}</Link>
    {tier && <Link to="/booking?package=custom" state={{property:{street:address.street,suburb:address.suburb,lotId:lot.id,area:lot.area}}} className="font-semibold underline">Overgrown lawn or extra work? Request a quote</Link>}
   </div>}
   <button type="button" className={btn} onClick={()=>{setManual(!manual);setSuggestions([]);}}>{manual?'Use address suggestions again':'Enter address manually instead'}</button>
   {manual && <p className="text-sm">Use the normal booking form if your address isn’t found. No price is guessed from an unverified block.</p>}
   <div><Link to="/booking?type=one_off" className="underline font-semibold">Continue without the map or address suggestions</Link></div>
  </div>
 </main>;
}
