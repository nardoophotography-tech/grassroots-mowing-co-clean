import { useEffect, useRef, useState } from 'react';
import { addressWhere, getAddresses, getLots, getMapNumbers, LOT_SOURCE, STREET_MAP, toMapPoint, type AddressMatch, type Lot } from '@/utils/queenslandLots';

const [initialX, initialY] = toMapPoint(139.4927, -20.7257);
const start = { x:initialX, y:initialY, size:560 };
const fmt = new Intl.NumberFormat('en-AU',{maximumFractionDigits:2});
const btn = 'min-h-11 min-w-11 rounded-lg border border-charcoal/30 bg-white px-2 font-semibold focus-visible:outline focus-visible:outline-2';
const stop = (c: AbortController) => c.abort();
function LotPicker({address,suburb,onPick}:{address:string;suburb:string;onPick?:(lot:Lot)=>void}) {
  const [view,setView] = useState(start);
  const [map,setMap] = useState<{lots:Lot[];limited:boolean;key:string}>();
  const [numbers,setNumbers] = useState<{key:string; points:Awaited<ReturnType<typeof getMapNumbers>>}>();
  const [retry,setRetry] = useState(0);
  const [mapError,setMapError] = useState(false);
  const [selected,setSelected] = useState<Lot>();
  const [matches,setMatches] = useState<AddressMatch[]>([]);
  const [searchStatus,setSearchStatus] = useState('');
  const [highlight,setHighlight] = useState('');
  const request = useRef<AbortController | null>(null);
  const left=view.x-view.size/2, bottom=view.y-view.size/2;
  const box=[left,bottom,left+view.size,bottom+view.size].join(',');
  const current = map?.key===box ? map : undefined;
  useEffect(() => {
    const c=new AbortController();
    const limit=setTimeout(()=>c.abort('timeout'),16000);
    setMapError(false);
    getLots(box,c.signal).then(x=>{
      setMap({...x,key:box});
      if (view.size <= 600) getMapNumbers(box,c.signal).then(points=>setNumbers({key:box,points})).catch(()=>{});
    }).catch(()=>{
      if (!c.signal.aborted || c.signal.reason==='timeout') setMapError(true);
    });
    return ()=>{ clearTimeout(limit); stop(c); };
  },[box,view.size,retry]);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    request.current?.abort();
    setMatches([]); setHighlight(''); setSelected(undefined); setSearchStatus('');
  },[address,suburb]);
  const go=(m:AddressMatch)=>{
    setView({x:m.x,y:m.y,size:280});setHighlight(m.lot);setSelected(undefined);
    setSearchStatus('Select the outlined block on the map to confirm.');
  };
  const search=async()=>{
    const where=addressWhere(address);
    if (!where){setSearchStatus('Enter a house number and street in Property address, or pick on the map below.');return;}
    request.current?.abort();
    const c=new AbortController();request.current=c;
    const limit=setTimeout(()=>c.abort('timeout'),16000);
    setMatches([]);setHighlight('');setSelected(undefined);setSearchStatus('Finding your address…');
    try {
      const results=await getAddresses(where,suburb,c.signal);
      if(c.signal.aborted)return;
      if(results.length===1)go(results[0]);
      else if(results.length>1){setMatches(results);setSearchStatus('Choose the matching address.');}
      else setSearchStatus('No exact house address found. You can pick the block on the map or keep booking.');
    } catch {if(!c.signal.aborted||c.signal.reason==='timeout')setSearchStatus('Address lookup unavailable. You can still book.');}
    finally {clearTimeout(limit);}
  };
  const pan=(x:number,y:number)=>setView(v=>({...v,x:v.x+x*v.size*.38,y:v.y+y*v.size*.38}));
  const zoom=(n:number)=>setView(v=>({...v,size:Math.max(90,Math.min(1100,Math.round(v.size*n)))}));
  const image=STREET_MAP+'?'+new URLSearchParams({bbox:box,bboxSR:'3857',imageSR:'3857',size:'512,512',format:'png32',f:'image'});
  const path=(lot:Lot)=>lot.rings.map(r=>r.map(([x,y],i)=>`${i?'L':'M'}${((x-left)/view.size*400).toFixed(2)},${(400-(y-bottom)/view.size*400).toFixed(2)}`).join(' ')+' Z').join(' ');
  return <div className="space-y-3 pb-3">
    <p className="text-sm">Pick a block on the map to see its recorded area. This is the whole lot, not the grass area. {onPick ? 'Use it to look up the lot for your quote.' : 'It doesn’t change your price.'}</p>
    <button type="button" onClick={search} className={btn}>Find my address</button>
    <p className="text-xs">This button checks the entered street address and suburb against Queensland’s public land records.</p>
    <p className="text-sm" role="status">{searchStatus}</p>
    {matches.length>1 && <ul className="max-h-36 overflow-auto">{matches.map(m=><li key={m.address+m.lot}><button type="button" className="min-h-11 underline text-left" onClick={()=>go(m)}>{m.address} ({m.lot})</button></li>)}</ul>}
    <div className="flex flex-wrap gap-1" aria-label="Map controls">
      {([['↑','Move map north',0,1],['↓','Move map south',0,-1],['←','Move map west',-1,0],['→','Move map east',1,0]] as const).map(([icon,label,x,y])=>
        <button key={label} type="button" className={btn} aria-label={label} onClick={()=>pan(x,y)}>{icon}</button>)}
      <button type="button" className={btn} aria-label="Zoom in" onClick={()=>zoom(.62)}>+</button>
      <button type="button" className={btn} aria-label="Zoom out" onClick={()=>zoom(1.6)}>−</button>
      <button type="button" className={btn} onClick={()=>setView(start)}>Reset</button>
    </div>
    <svg viewBox="0 0 400 400" role="group" aria-label="Selectable lot boundaries" className="mx-auto block aspect-square w-full max-w-[28rem] rounded-lg border border-charcoal/30 bg-cream">
      <image href={image} width="400" height="400" aria-hidden="true" />
      {current?.lots.map(lot=><path data-lot={lot.id} key={lot.id} d={path(lot)} fillRule="evenodd"
        fill={selected?.id===lot.id?'#a86b226b':highlight===lot.id?'#f9dc5c96':'#ffffff0d'} stroke={selected?.id===lot.id||highlight===lot.id?'#763f07':'#31534c'} strokeWidth={selected?.id===lot.id||highlight===lot.id?3:1}
        aria-hidden="true" style={{cursor:'pointer'}} onClick={()=>{setSelected(lot);onPick?.(lot);if(onPick)setSearchStatus('Block selected.')}} />)}
      {numbers?.key===box && numbers.points.map(n=><text key={n.id} data-map-number={n.number}
        x={(n.x-left)/view.size*400} y={400-(n.y-bottom)/view.size*400} textAnchor="middle" dominantBaseline="central"
        fill="#202421" stroke="white" strokeWidth="2.5" paintOrder="stroke" fontSize="11" pointerEvents="none"
        aria-hidden="true">{n.number}</text>)}
    </svg>
    <p role="status" className="text-sm">{mapError?'Map unavailable. You can keep booking.':!current?'Loading blocks…':current.limited?'Zoom in to show all blocks in this area.':!current.lots.length?'No blocks found in this view. Try moving the map.':''}</p>
    {mapError && <button type="button" className={btn} onClick={()=>setRetry(n=>n+1)}>Retry map</button>}
    {!!current?.lots.length && <label className="block text-sm">Or choose a lot number
      <select className="ml-2 min-h-11 max-w-full rounded border bg-white px-2 text-charcoal" value={current.lots.some(l=>l.id===selected?.id)?selected?.id:''} onChange={e=>{const lot=current.lots.find(l=>l.id===e.target.value);setSelected(lot);if(lot)onPick?.(lot)}}>
        <option value="">Choose a lot</option>{current.lots.map(l=><option key={l.id} value={l.id}>{l.id}</option>)}
      </select>
    </label>}
    {selected && !onPick && <div role="status" className="rounded-lg bg-cream p-3">
      <strong>{selected.area===null?'Recorded block size unavailable':`Whole block: ${fmt.format(selected.area)} m²`}</strong>
      <div className="text-xs">Lot/plan: {selected.id}. For properties with more than one lot, this is the selected lot only.</div>
    </div>}
    <p className="text-xs">Map guide only, not a survey. Source: <a className="underline" href={LOT_SOURCE} target="_blank" rel="noreferrer">State of Queensland, land parcel records</a> (<a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>).</p>
  </div>;
}
export function WholeBlockMap({address,suburb,onPick,label}:{address:string;suburb:string;onPick?:(lot:Lot)=>void;label?:string}) {
  const [open,setOpen] = useState(false);
  return <details className="rounded-xl border border-ochre/30 bg-white px-3 text-charcoal" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-3 font-semibold">{label ?? 'Find my block size on the map (optional)'}</summary>
    {open && <LotPicker address={address} suburb={suburb} onPick={onPick} />}
  </details>;
}
